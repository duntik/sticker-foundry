import { existsSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { clickMenu, discPng, launch } from './helpers'

type Content = { type: string; text?: string; data?: string }[]

/** An MCP client on the built server, started the way the AI agents dialog says to. */
async function agent(app: ElectronApplication, userData: string): Promise<Client> {
  const client = new Client({ name: 'e2e', version: '1' })
  await client.connect(
    new StdioClientTransport({
      command: await app.evaluate(() => process.execPath),
      args: [resolve('out/main/mcp.js'), userData, resolve('.')],
      env: { ...(process.env as Record<string, string>), ELECTRON_RUN_AS_NODE: '1' }
    })
  )
  return client
}

async function call(
  client: Client,
  name: string,
  args: object = {}
): Promise<{ error: boolean; text: string; content: Content }> {
  const r = await client.callTool({ name, arguments: { ...args } })
  const content = r.content as Content
  return {
    error: r.isError === true,
    text: content.find((c) => c.type === 'text')?.text ?? '',
    content
  }
}

function discFile(): string {
  const file = join(mkdtempSync(join(tmpdir(), 'agent-')), 'disc.png')
  writeFileSync(file, discPng())
  return file
}

/** Stands in for a printer: records what is sent. */
async function fakePrinter(app: ElectronApplication, page: Page): Promise<() => Promise<number>> {
  await app.evaluate(({ ipcMain }) => {
    const g = globalThis as unknown as { sent: number }
    g.sent = 0
    const answer = (channel: string, reply: () => unknown): void => {
      ipcMain.removeHandler(channel)
      ipcMain.handle(channel, reply)
    }
    answer('icolor:queues', () => [{ name: 'Fake LX610', uri: 'fake', enabled: true }])
    answer('icolor:queue-state', () => ({ state: 'idle', message: '' }))
    answer('icolor:send', () => {
      g.sent++
      return { jobs: ['1'] }
    })
  })
  await page.reload()
  await expect(page.locator('.printer select')).toHaveValue('Fake LX610')
  return () => app.evaluate(() => (globalThis as unknown as { sent: number }).sent)
}

test('an agent makes stickers in the open window, and the user can undo it', async () => {
  const { app, page, userData } = await launch({}, 'en', { agents: true })
  const client = await agent(app, userData)
  const { tools } = await client.listTools()
  expect(tools.map((t) => t.name)).toContain('preview_label')

  let state = JSON.parse((await call(client, 'add_images', { paths: [discFile()] })).text)
  expect(state.stickers).toHaveLength(1)
  expect(state.labels).toHaveLength(1)
  await expect(page.locator('[data-sticker]')).toHaveCount(1)

  const id = state.stickers[0].id
  state = JSON.parse(
    (
      await call(client, 'update_sticker', {
        id,
        settings: { heightMm: 30, rimFill: '#ff8800' },
        quantity: 4
      })
    ).text
  )
  expect(state.stickers[0]).toMatchObject({
    quantity: 4,
    settings: { heightMm: 30, rimFill: '#ff8800' }
  })
  expect(state.labels[0].copies).toHaveLength(4)

  const preview = await call(client, 'preview_label')
  const png = Buffer.from(preview.content.find((c) => c.type === 'image')!.data!, 'base64')
  expect(png.subarray(1, 4).toString()).toBe('PNG')
  expect(png.length).toBeGreaterThan(5000)

  const copyId = state.labels[0].copies[0].copyId
  state = JSON.parse((await call(client, 'move_copy', { copyId, xMm: 60, yMm: 90 })).text)
  expect(state.labels[0].copies.find((c: { copyId: string }) => c.copyId === copyId)).toMatchObject(
    { xMm: 60, yMm: 90, pinned: true }
  )
  expect((await call(client, 'move_copy', { copyId, xMm: 100 })).text).toContain('usable area')

  state = JSON.parse(
    (await call(client, 'set_layout', { mode: 'sheet', sheetLengthMm: 100, sheetStyle: 'grid-2' }))
      .text
  )
  expect(state.layout).toMatchObject({ mode: 'sheet', sheetLengthMm: 100, sheetStyle: 'grid-2' })
  expect(state.labels[0].lengthMm).toBeCloseTo(100, 0)
  // one tool call is one step
  await clickMenu(app, ['Edit', 'Undo'])
  state = JSON.parse((await call(client, 'get_state')).text)
  expect(state.layout.mode).toBe('free')

  const file = join(mkdtempSync(join(tmpdir(), 'agent-')), 'made.icstudio')
  expect((await call(client, 'save_project')).text).toContain('no file yet')
  expect((await call(client, 'save_project', { path: file })).error).toBe(false)
  expect(existsSync(file)).toBe(true)
  await expect(page.getByText('made.icstudio')).toBeVisible()
  expect(JSON.parse((await call(client, 'new_project')).text).stickers).toHaveLength(0)
  expect(
    JSON.parse((await call(client, 'open_project', { path: file })).text).stickers
  ).toHaveLength(1)
  await client.close()
  await app.close()
})

test('an agent can’t print until the user allows it', async () => {
  const { app, page, userData } = await launch({}, 'en', { agents: true })
  const sent = await fakePrinter(app, page)
  const client = await agent(app, userData)
  expect((await call(client, 'request_print')).text).toContain('Add images')
  await call(client, 'add_images', { paths: [discFile()] })

  const dialog = page.getByRole('dialog')
  let asked = call(client, 'request_print')
  await expect(dialog).toContainText('Fake LX610')
  await expect(dialog).toContainText('Force 10, speed 20')
  expect((await call(client, 'undo')).text).toContain('dialog is open')
  await dialog.getByRole('button', { name: 'Don’t start' }).click()
  expect(await asked).toMatchObject({ error: true, text: 'The user decided not to print' })
  expect(await sent()).toBe(0)

  asked = call(client, 'request_print')
  await dialog.getByRole('button', { name: 'Print and cut' }).click()
  expect((await asked).error).toBe(false)
  expect(await sent()).toBe(1)
  await client.close()
  await app.close()
})

test('unsaved work is only given up by the user', async () => {
  const { app, page, userData } = await launch({}, 'en', { agents: true })
  const client = await agent(app, userData)
  await call(client, 'add_images', { paths: [discFile()] })
  const asked = call(client, 'new_project')
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
  expect((await asked).text).toContain('kept the open project')
  await expect(page.locator('[data-sticker]')).toHaveCount(1)
  await client.close()
  await app.close()
})

test('agents are off until the user turns them on', async () => {
  const { app, page, userData } = await launch()
  const client = await agent(app, userData)
  expect(await call(client, 'get_state')).toMatchObject({
    error: true,
    text: expect.stringContaining('turned off')
  })
  await clickMenu(app, ['Help', 'AI Agents…'])
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('checkbox').click()
  await expect(dialog).toContainText('--scope user sticker-foundry')
  expect((await call(client, 'get_state')).error).toBe(false)
  await expect(dialog).toContainText('Connected now: 1')
  await dialog.getByRole('checkbox').click()
  await expect(dialog).not.toContainText('claude mcp add')
  expect((await call(client, 'get_state')).text).toContain('turned off')
  await client.close()
  await app.close()
})
