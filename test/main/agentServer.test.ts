import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { createConnection, type Socket } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { afterEach, expect, test, vi } from 'vitest'
import { AgentServer, prepareCall } from '../../src/main/agentServer'
import type { AgentConnection, PipeReply } from '../../src/shared/agentProtocol'

const dir = (): string => mkdtempSync(join(tmpdir(), 'icolor-agent-'))
const servers: AgentServer[] = []
afterEach(() => servers.splice(0).forEach((s) => s.stop()))

async function start(run: ConstructorParameters<typeof AgentServer>[1]): Promise<{
  server: AgentServer
  file: string
  connection: AgentConnection
}> {
  const d = dir()
  const server = new AgentServer(d, run)
  servers.push(server)
  await server.start()
  const file = join(d, 'agent.json')
  return { server, file, connection: JSON.parse(readFileSync(file, 'utf8')) }
}

const connect = (pipe: string): Promise<Socket> =>
  new Promise((ok, fail) => {
    const s = createConnection(pipe, () => ok(s)).once('error', fail)
  })
const closed = (s: Socket): Promise<void> => new Promise((r) => void s.once('close', () => r()))
const reply = (s: Socket): Promise<PipeReply> =>
  new Promise((r) => createInterface({ input: s }).once('line', (l) => r(JSON.parse(l))))

test('a call with the token is checked, carried out and answered', async () => {
  const run = vi.fn(async () => ({ text: 'done', png: new Uint8Array([1, 2]) }))
  const { server, connection } = await start(run)
  const s = await connect(connection.pipe)
  s.write(`${connection.token}\n${JSON.stringify({ id: 7, tool: 'preview_label', args: {} })}\n`)
  expect(await reply(s)).toEqual({ id: 7, ok: true, text: 'done', pngBase64: 'AQI=' })
  expect(run).toHaveBeenCalledWith({ tool: 'preview_label', args: { label: 1 }, files: [] })
  expect(server.connected).toBe(1)
})

test('without the token the connection is closed and nothing runs', async () => {
  const run = vi.fn(async () => ({ text: '' }))
  const { connection } = await start(run)
  const s = await connect(connection.pipe)
  const gone = closed(s)
  s.write(`${'0'.repeat(64)}\n${JSON.stringify({ id: 1, tool: 'get_state', args: {} })}\n`)
  await gone
  expect(run).not.toHaveBeenCalled()
})

test('stopping removes the connection file and disconnects agents', async () => {
  const { server, file, connection } = await start(async () => ({ text: '' }))
  const s = await connect(connection.pipe)
  const gone = closed(s)
  s.write(connection.token + '\n')
  await vi.waitFor(() => expect(server.connected).toBe(1))
  server.stop()
  await gone
  expect(existsSync(file)).toBe(false)
  await expect(connect(connection.pipe)).rejects.toThrow()
})

test('unknown tools and wrong arguments are refused with a reason', async () => {
  await expect(prepareCall('format_disk', {})).rejects.toThrow('no tool "format_disk"')
  await expect(prepareCall('toString', {})).rejects.toThrow('no tool')
  await expect(prepareCall('set_job', { copies: 1000 })).rejects.toThrow('copies')
  await expect(prepareCall('update_sticker', { id: 'a', settings: { nope: 1 } })).rejects.toThrow(
    'nope'
  )
})

test('knife settings and calibration can’t be reached', async () => {
  for (const key of ['force', 'cut', 'speed', 'calibration'])
    await expect(prepareCall('set_job', { [key]: 1 })).rejects.toThrow(key)
})

test('only local files of the right kind are read', async () => {
  const d = dir()
  const png = join(d, 'a.png')
  writeFileSync(png, 'png')
  expect((await prepareCall('add_images', { paths: [png] })).files).toEqual([
    { name: 'a.png', bytes: new Uint8Array(Buffer.from('png')) }
  ])
  const refused = (path: string, why: string): Promise<void> =>
    expect(prepareCall('add_images', { paths: [path] })).rejects.toThrow(why)
  await refused('a.png', 'absolute path')
  await refused('//server/share/a.png', 'absolute path')
  await refused('\\\\server\\share\\a.png', 'absolute path')
  await refused(join(d, 'secret.txt'), 'not an image')
  await refused(join(d, 'missing.png'), 'no file')
})

test('saving never replaces another file', async () => {
  const d = dir()
  const taken = join(d, 'taken.icstudio')
  writeFileSync(taken, '')
  await expect(prepareCall('save_project', { path: taken })).rejects.toThrow('already exists')
  await expect(prepareCall('save_project', { path: join(d, 'x.bat') })).rejects.toThrow('.icstudio')
  const path = resolve(d, 'new.icstudio')
  expect((await prepareCall('save_project', { path })).args).toEqual({ path })
})
