import { join } from 'node:path'
import { app, ipcMain, type BrowserWindow } from 'electron'
import type { AgentAccess, AgentCall, AgentReply, AgentResult } from '../shared/agentProtocol'
import { AGENT_TOOLS } from '../shared/agentTools'
import { IPC } from '../shared/api'
import { AgentServer } from './agentServer'
import { readSettings, writeSettings } from './settings'

const quote = (s: string): string => `"${s}"`

/** How an agent starts the MCP server: this app's own executable, run as plain Node on mcp.js. */
export function agentConfig(
  exe: string,
  mcpScript: string,
  userData: string,
  devApp?: string
): Pick<AgentAccess, 'command' | 'json'> {
  const args = [mcpScript, userData, ...(devApp ? [devApp] : [])]
  const env = { ELECTRON_RUN_AS_NODE: '1' }
  return {
    // no `--` before the program: PowerShell drops it on the way to claude
    command: `claude mcp add --env ELECTRON_RUN_AS_NODE=1 --scope user sticker-foundry ${[exe, ...args].map(quote).join(' ')}`,
    json: JSON.stringify(
      { mcpServers: { 'sticker-foundry': { command: exe, args, env } } },
      null,
      2
    )
  }
}

/** AI agent access: the setting, the local server, and handing tool calls to the window. */
export class Agents {
  private readonly dir = app.getPath('userData')
  private readonly waiting = new Map<number, (r: AgentReply) => void>()
  private nextCall = 1
  private readonly server = new AgentServer(
    this.dir,
    (call) => this.toWindow(call),
    () => this.changed()
  )

  /** `window` is the open window once it can take calls. */
  constructor(private readonly window: () => BrowserWindow | null) {
    ipcMain.handle(IPC.agentAccess, () => this.access())
    ipcMain.handle(IPC.setAgentAccess, (_e, on: unknown) => this.allow(on === true))
    ipcMain.on(IPC.agentReply, (_e, callId: number, reply: AgentReply) => {
      this.waiting.get(callId)?.(reply)
      this.waiting.delete(callId)
    })
    app.on('will-quit', () => this.server.stop())
  }

  /** Starts taking agents if the user has allowed them. */
  async start(): Promise<void> {
    if (readSettings(this.dir).agents === true) await this.server.start()
  }

  /** The window reloaded or closed: nothing it was asked will be answered any more. */
  windowGone(): void {
    for (const answer of this.waiting.values())
      answer({ ok: false, error: 'The app window was closed' })
    this.waiting.clear()
  }

  private async allow(on: boolean): Promise<AgentAccess> {
    if (on) await this.server.start()
    else this.server.stop()
    writeSettings(this.dir, { agents: on })
    return this.access()
  }

  private access(): AgentAccess {
    return {
      enabled: this.server.running,
      connected: this.server.connected,
      ...agentConfig(
        process.execPath,
        join(__dirname, 'mcp.js'),
        this.dir,
        app.isPackaged ? undefined : app.getAppPath()
      )
    }
  }

  private changed(): void {
    this.window()?.webContents.send(IPC.agentAccessChanged, this.access())
  }

  private toWindow(call: Omit<AgentCall, 'callId'>): Promise<AgentResult> {
    const window = this.window()
    if (!window)
      return Promise.reject(
        new Error('Sticker Foundry has no open window. Ask the user to open it.')
      )
    const callId = this.nextCall++
    return new Promise((resolve, reject) => {
      this.waiting.set(callId, (r) => (r.ok ? resolve(r.result) : reject(new Error(r.error))))
      // these may ask the user something, who is likely looking at the agent
      if ('destructive' in AGENT_TOOLS[call.tool] && !window.isFocused()) window.flashFrame(true)
      window.webContents.send(IPC.agentCall, { ...call, callId })
    })
  }
}
