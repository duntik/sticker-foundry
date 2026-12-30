import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import type { Socket } from 'node:net'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { WIN_HELPER_SCRIPT } from './winHelperScript'

/** Runs one request in the helper and returns its answer. Injectable, so tests need no Windows. */
export type HelperCall = <T>(request: { op: string } & Record<string, unknown>) => Promise<T>

/** Jobs can wait on a slow driver; everything else answers in a second or two. */
const TIMEOUT_MS = 30_000
const SEND_TIMEOUT_MS = 180_000
const SENDS = ['raw', 'pdf']

/** By absolute path: an Electron app's PATH can be anything. */
const POWERSHELL = join(
  process.env.SystemRoot ?? 'C:\\Windows',
  'System32\\WindowsPowerShell\\v1.0\\powershell.exe'
)

/** Reads the script from the first input line: no script file, so no execution policy to get past. */
const BOOTSTRAP =
  '. ([scriptblock]::Create([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::In.ReadLine()))))'

const encode = (text: string): string => Buffer.from(text, 'utf8').toString('base64') + '\n'

type Reply = { ok: true; value: unknown } | { ok: false; error: string }

interface Helper {
  child: ChildProcessWithoutNullStreams
  /** Takes the answer to the request in progress; null when idle. */
  answer: ((r: Reply) => void) | null
}

/** One helper process, started on first use and kept: starting it takes about a second. */
let running: Helper | null = null

function start(): Helper {
  const child = spawn(
    POWERSHELL,
    ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', BOOTSTRAP],
    { windowsHide: true }
  )
  const helper: Helper = { child, answer: null }
  let stderr = ''
  const stopped = (reason: string): void => {
    if (running === helper) running = null
    helper.answer?.({ ok: false, error: reason })
  }
  child.stderr.setEncoding('utf8').on('data', (s: string) => (stderr = (stderr + s).slice(-2000)))
  child.stdin.on('error', () => {}) // the exit handler reports it
  child.on('error', (e) => stopped(`Could not start Windows PowerShell: ${e.message}`))
  child.on('exit', () => stopped(stderr.trim() || 'The Windows printing helper stopped'))
  createInterface({ input: child.stdout }).on('line', (line) => {
    let reply: Reply
    try {
      reply = JSON.parse(Buffer.from(line, 'base64').toString('utf8')) as Reply
    } catch {
      reply = { ok: false, error: `Unexpected answer from the Windows printing helper: ${line}` }
      if (running === helper) running = null
      child.kill()
    }
    helper.answer?.(reply)
  })
  // An idle helper must not keep a CLI running. A request in progress does, through its timer.
  child.unref()
  for (const s of [child.stdin, child.stdout, child.stderr]) (s as unknown as Socket).unref()
  child.stdin.write(encode(WIN_HELPER_SCRIPT))
  return helper
}

function runRequest(request: { op: string }): Promise<Reply> {
  return new Promise((resolve) => {
    const helper = (running ??= start())
    const sending = SENDS.includes(request.op)
    const timer = setTimeout(
      () => {
        if (running === helper) running = null
        helper.answer?.({
          ok: false,
          error: sending
            ? 'The printer driver did not answer. The job may still have been sent, so check the print queue before trying again.'
            : 'The printer driver did not answer.'
        })
        helper.child.kill()
      },
      sending ? SEND_TIMEOUT_MS : TIMEOUT_MS
    )
    helper.answer = (r) => {
      clearTimeout(timer)
      helper.answer = null
      resolve(r)
    }
    helper.child.stdin.write(encode(JSON.stringify(request)))
  })
}

/** Requests run one at a time, so a status check waits for a print instead of timing out behind it. */
let last: Promise<unknown> = Promise.resolve()

export const callHelper: HelperCall = async <T>(request: { op: string }) => {
  const mine = last.then(() => runRequest(request))
  last = mine
  const reply = await mine
  if (!reply.ok) throw new Error(reply.error)
  return reply.value as T
}
