import type { DroppedFile } from './api'
import type { AgentToolName } from './agentTools'

/** What a tool gives back: text for the agent, and for preview_label a PNG. */
export interface AgentResult {
  text: string
  png?: Uint8Array
}

/** A checked tool call on its way to the window, with the files it names already read. */
export interface AgentCall {
  callId: number
  tool: AgentToolName
  args: unknown
  files: DroppedFile[]
}

export type AgentReply = { ok: true; result: AgentResult } | { ok: false; error: string }

/** The AI agents dialog: whether access is on, and how to connect. */
export interface AgentAccess {
  enabled: boolean
  /** Agents connected right now. */
  connected: number
  /** For Claude Code, ready to paste into a terminal. */
  command: string
  /** For apps that take an mcpServers JSON block (Claude Desktop, Cursor and others). */
  json: string
}

/** agent.json in the user-data folder, there while the app takes agents. Rewritten on every start. */
export interface AgentConnection {
  pipe: string
  token: string
}
export const AGENT_FILE = 'agent.json'

/** One line of JSON each way over the pipe; the first line is the token. */
export type PipeRequest = { id: number; tool: string; args: unknown }
export type PipeReply =
  | { id: number; ok: true; text: string; pngBase64?: string }
  | { id: number; ok: false; error: string }
