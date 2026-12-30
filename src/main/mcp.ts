/**
 * The MCP server an AI agent starts (stdio). It holds no state: it lists the tools and passes each
 * call to the running app over a local pipe, starting the app if needed. Runs under plain Node
 * (ELECTRON_RUN_AS_NODE), so it must not import electron.
 *   mcp.js <user-data folder> [app folder, in development]
 */
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createConnection, type Socket } from 'node:net'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js'
import { z } from 'zod'
import { version } from '../../package.json'
import {
  AGENT_FILE,
  type AgentConnection,
  type PipeReply,
  type PipeRequest
} from '../shared/agentProtocol'
import { AGENT_INSTRUCTIONS, AGENT_TOOLS } from '../shared/agentTools'
import { readSettings } from './settings'

const [userData, devApp] = process.argv.slice(2)
const START_TIMEOUT_MS = 30_000

const OFF =
  'AI agents are turned off in Sticker Foundry. Ask the user to open it and turn them on under Help → AI Agents.'

function connect(): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const { pipe, token } = JSON.parse(
      readFileSync(join(userData, AGENT_FILE), 'utf8')
    ) as AgentConnection
    const socket = createConnection(pipe, () => {
      socket.write(token + '\n')
      resolve(socket)
    })
    socket.once('error', reject)
  })
}

function startApp(): void {
  const env = { ...process.env }
  delete env.ELECTRON_RUN_AS_NODE
  const args = [...(devApp ? [devApp] : []), `--user-data-dir=${userData}`]
  spawn(process.execPath, args, { detached: true, stdio: 'ignore', env }).unref()
}

/** The app, already running or started now. */
async function reachApp(): Promise<Socket> {
  try {
    return await connect()
  } catch {
    if (readSettings(userData).agents !== true) throw new Error(OFF)
  }
  startApp()
  const deadline = Date.now() + START_TIMEOUT_MS
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 300))
    try {
      return await connect()
    } catch {
      // not up yet
    }
  }
  throw new Error('Sticker Foundry did not start. Ask the user to open it.')
}

let app: Promise<Socket> | null = null
let nextId = 1
const waiting = new Map<number, (r: PipeReply) => void>()

/** The connection to the app, made on first use and again after the app was closed. */
function appSocket(): Promise<Socket> {
  app ??= reachApp().then(
    (socket) => {
      const lost = (): void => {
        app = null
        for (const [id, answer] of waiting)
          answer({ id, ok: false, error: 'Sticker Foundry was closed, or agents were turned off.' })
        waiting.clear()
      }
      socket.on('error', () => {}) // close follows
      socket.on('close', lost)
      createInterface({ input: socket }).on('line', (line) => {
        const reply = JSON.parse(line) as PipeReply
        waiting.get(reply.id)?.(reply)
        waiting.delete(reply.id)
      })
      return socket
    },
    (e: unknown) => {
      app = null
      throw e
    }
  )
  return app
}

async function call(tool: string, args: unknown): Promise<PipeReply> {
  const socket = await appSocket()
  const id = nextId++
  return new Promise((resolve) => {
    waiting.set(id, resolve)
    socket.write(JSON.stringify({ id, tool, args } satisfies PipeRequest) + '\n')
  })
}

const server = new Server(
  { name: 'sticker-foundry', title: 'Sticker Foundry', version },
  { capabilities: { tools: {} }, instructions: AGENT_INSTRUCTIONS }
)

server.setRequestHandler(ListToolsRequestSchema, () => ({
  tools: Object.entries(AGENT_TOOLS).map(([name, tool]) => ({
    name,
    title: tool.title,
    description: tool.description,
    inputSchema: z.toJSONSchema(tool.input, { io: 'input' }) as { type: 'object' },
    annotations: {
      title: tool.title,
      readOnlyHint: 'readOnly' in tool,
      destructiveHint: 'destructive' in tool,
      openWorldHint: false
    }
  }))
}))

server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
  try {
    const r = await call(params.name, params.arguments)
    if (!r.ok) return { isError: true, content: [{ type: 'text', text: r.error }] }
    return {
      content: [
        ...(r.pngBase64
          ? [{ type: 'image' as const, data: r.pngBase64, mimeType: 'image/png' }]
          : []),
        { type: 'text' as const, text: r.text }
      ]
    }
  } catch (e) {
    const text = e instanceof Error ? e.message : String(e)
    return { isError: true, content: [{ type: 'text', text }] }
  }
})

if (!userData) {
  console.error('usage: mcp.js <user-data folder>')
  process.exit(1)
}
// the agent closed: stop, and leave the app open for the user
process.stdin.on('end', () => process.exit(0))
void server.connect(new StdioServerTransport())
