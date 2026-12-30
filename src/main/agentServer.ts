import { randomBytes, timingSafeEqual } from 'node:crypto'
import { existsSync, rmSync, writeFileSync } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import { createServer, type Server, type Socket } from 'node:net'
import { tmpdir } from 'node:os'
import { basename, extname, isAbsolute, join, normalize } from 'node:path'
import { createInterface } from 'node:readline'
import {
  AGENT_FILE,
  type AgentCall,
  type AgentConnection,
  type AgentResult,
  type PipeReply,
  type PipeRequest
} from '../shared/agentProtocol'
import { AGENT_TOOLS, isAgentTool, type AgentArgs } from '../shared/agentTools'
import type { DroppedFile } from '../shared/api'
import { IMAGE_FILE } from '../shared/images'

const MAX_FILE_BYTES = 64 * 1024 * 1024
/** A tool call is a few hundred bytes; anything this long isn't one. */
const MAX_REQUEST_CHARS = 1024 * 1024

/**
 * A path from an agent: absolute, on this computer, with the right extension. Network paths are
 * refused, because just opening one signs in to the server it names.
 */
export function agentPath(path: string, ok: RegExp, wanted: string): string {
  const p = normalize(path)
  if (!isAbsolute(p) || /^[\\/]{2}/.test(p))
    throw new Error(`Give an absolute path on this computer, not "${path}"`)
  if (!ok.test(extname(p))) throw new Error(`"${path}" is not ${wanted}`)
  return p
}

async function readFrom(path: string): Promise<DroppedFile> {
  const info = await stat(path).catch(() => null)
  if (!info?.isFile()) throw new Error(`There is no file at "${path}"`)
  if (info.size > MAX_FILE_BYTES) throw new Error(`"${path}" is larger than 64 MB`)
  return { name: basename(path), bytes: new Uint8Array(await readFile(path)) }
}

const PROJECT = /^\.icstudio$/i
const imagePath = (p: string): string => agentPath(p, IMAGE_FILE, 'an image the app can read')

/** Checks a call's arguments and reads the files it names. Throws with a message for the agent. */
export async function prepareCall(tool: unknown, raw: unknown): Promise<Omit<AgentCall, 'callId'>> {
  if (!isAgentTool(tool)) throw new Error(`There is no tool "${String(tool)}"`)
  const parsed = AGENT_TOOLS[tool].input.safeParse(raw ?? {})
  if (!parsed.success)
    throw new Error(
      parsed.error.issues.map((i) => `${i.path.join('.') || 'arguments'}: ${i.message}`).join('; ')
    )
  const args = parsed.data
  let files: DroppedFile[] = []
  if (tool === 'add_images') {
    const paths = (args as AgentArgs<'add_images'>).paths.map(imagePath)
    files = await Promise.all(paths.map(readFrom))
  } else if (tool === 'set_layout') {
    const image = (args as AgentArgs<'set_layout'>).backgroundImage
    if (image && image !== 'none') files = [await readFrom(imagePath(image))]
  } else if (tool === 'open_project') {
    const a = args as AgentArgs<'open_project'>
    a.path = agentPath(a.path, PROJECT, 'an .icstudio project')
    files = [await readFrom(a.path)]
  } else if (tool === 'save_project') {
    const a = args as AgentArgs<'save_project'>
    if (a.path) {
      a.path = agentPath(a.path, PROJECT, 'an .icstudio file name')
      if (existsSync(a.path))
        throw new Error(
          `"${a.path}" already exists. Leave out path to save to the project’s own file, or give a new name.`
        )
    }
  }
  return { tool, args, files }
}

const sameToken = (a: string, b: string): boolean =>
  a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b))

/**
 * Takes tool calls from the MCP server process (mcp.ts) over a local pipe. Only programs that can
 * read agent.json in the user's own app folder know the pipe's name and token.
 */
export class AgentServer {
  private server: Server | null = null
  private readonly sockets = new Set<Socket>()

  constructor(
    private readonly dir: string,
    /** Carries out a checked call in the window. */
    private readonly run: (call: Omit<AgentCall, 'callId'>) => Promise<AgentResult>,
    private readonly onChange: () => void = () => {}
  ) {}

  get running(): boolean {
    return this.server !== null
  }
  get connected(): number {
    return this.sockets.size
  }

  async start(): Promise<void> {
    if (this.server) return
    const name = `sticker-foundry-${randomBytes(12).toString('hex')}`
    const pipe =
      process.platform === 'win32' ? `\\\\.\\pipe\\${name}` : join(tmpdir(), `${name}.sock`)
    const token = randomBytes(32).toString('hex')
    const server = createServer((s) => this.accept(s, token))
    this.server = server
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(pipe, resolve)
    }).catch((e: unknown) => {
      this.server = null
      throw e
    })
    writeFileSync(
      join(this.dir, AGENT_FILE),
      JSON.stringify({ pipe, token } satisfies AgentConnection),
      { mode: 0o600 }
    )
  }

  stop(): void {
    if (!this.server) return
    rmSync(join(this.dir, AGENT_FILE), { force: true })
    this.server.close()
    this.server = null
    for (const s of this.sockets) s.destroy()
  }

  private accept(socket: Socket, token: string): void {
    let known = false
    let pending = 0
    socket.setEncoding('utf8')
    socket.on('error', () => socket.destroy())
    socket.on('data', (chunk: string) => {
      // counts only since the last line break, so many small requests are fine
      const cut = chunk.lastIndexOf('\n')
      pending = cut < 0 ? pending + chunk.length : chunk.length - cut - 1
      if (pending > MAX_REQUEST_CHARS) socket.destroy()
    })
    socket.on('close', () => {
      if (this.sockets.delete(socket)) this.onChange()
    })
    createInterface({ input: socket }).on('line', (line) => {
      if (known) void this.answer(socket, line)
      else if (sameToken(line, token)) {
        known = true
        this.sockets.add(socket)
        this.onChange()
      } else socket.destroy()
    })
  }

  private async answer(socket: Socket, line: string): Promise<void> {
    let id = 0
    let reply: PipeReply
    try {
      const r = JSON.parse(line) as PipeRequest
      id = r.id
      const { text, png } = await this.run(await prepareCall(r.tool, r.args))
      reply = { id, ok: true, text, pngBase64: png && Buffer.from(png).toString('base64') }
    } catch (e) {
      reply = { id, ok: false, error: e instanceof Error ? e.message : String(e) }
    }
    if (!socket.destroyed) socket.write(JSON.stringify(reply) + '\n')
  }
}
