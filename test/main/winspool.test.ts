import { existsSync } from 'node:fs'
import { expect, test } from 'vitest'
import type { HelperCall } from '../../src/main/winHelper'
import {
  findQueues,
  queueState,
  submitPdf,
  submitRaw,
  type WinQueue
} from '../../src/main/winspool'

type Request = Parameters<HelperCall>[0]

function fakeHelper(answer: (r: Request) => unknown): { call: HelperCall; requests: Request[] } {
  const requests: Request[] = []
  const call = (async (r: Request) => {
    requests.push(r)
    return answer(r)
  }) as HelperCall
  return { call, requests }
}

const queue = (q: Partial<WinQueue>): WinQueue => ({
  name: 'Office',
  driver: 'HP Universal',
  port: 'USB001',
  device: '',
  status: 'Normal',
  ...q
})

test('findQueues knows the printer by USB device, driver or queue name', async () => {
  const { call } = fakeHelper(() => ({
    queues: [
      queue({}),
      queue({ name: 'Labels', device: 'PrimeraLX610', port: 'USB002' }),
      queue({ name: 'DTM', driver: 'DTM Print LX610e Color Label Printer', status: 'Paused' }),
      queue({ name: 'UniNet iColor 250' })
    ]
  }))
  expect(await findQueues(call, undefined)).toEqual([
    { name: 'Labels', uri: 'USB002', enabled: true },
    { name: 'DTM', uri: 'USB001', enabled: false },
    { name: 'UniNet iColor 250', uri: 'USB001', enabled: true }
  ])
})

test('ICOLOR_QUEUE names the one queue to use', async () => {
  const { call } = fakeHelper(() => ({ queues: [queue({}), queue({ name: 'LX610' })] }))
  expect((await findQueues(call, 'Office')).map((q) => q.name)).toEqual(['Office'])
  expect(await findQueues(call, 'missing')).toEqual([])
})

test.each([
  ['Normal', [], 'idle'],
  ['Normal', ['Printing'], 'printing'],
  ['Paused', ['Error'], 'disabled'],
  ['Offline', [], 'error'],
  ['Normal', ['Error, Printing, Retained'], 'error']
])('queueState: %s with jobs %j is %s', async (status, jobs, state) => {
  const { call } = fakeHelper(() => ({ status, jobs }))
  expect((await queueState('q', call)).state).toBe(state)
})

test('queueState is unknown, with the reason, when the queue is gone', async () => {
  const { call } = fakeHelper(() => {
    throw new Error('No such printer')
  })
  expect(await queueState('q', call)).toEqual({ state: 'unknown', message: 'No such printer' })
})

test('submitRaw passes the bytes on unchanged', async () => {
  const { call, requests } = fakeHelper(() => ({ job: 7 }))
  const bytes = new Uint8Array([0x1b, 0x2a, 0x12, 0x0c, 0x40, 0x00, 0xff])
  expect(await submitRaw('LX610', bytes, 'cut', call)).toBe('7')
  expect(requests[0]).toMatchObject({ op: 'raw', queue: 'LX610', title: 'cut' })
  expect([...Buffer.from(requests[0].data as string, 'base64')]).toEqual([...bytes])
})

test('submitPdf draws the label at 600 dpi and cleans up after itself', async () => {
  const { call, requests } = fakeHelper((r) => {
    expect(existsSync(r.path as string)).toBe(true)
    return { job: 8 }
  })
  expect(await submitPdf('LX610', new Uint8Array([1]), 'label', { lengthMm: 101.6 }, call)).toBe(
    '8'
  )
  expect(requests[0]).toMatchObject({
    op: 'pdf',
    widthMm: 107.95,
    lengthMm: 101.6,
    widthPx: 2550,
    heightPx: 2400
  })
  expect(existsSync(requests[0].path as string)).toBe(false)
})

test('submitPdf says what to check when the driver refuses the label size', async () => {
  const { call } = fakeHelper(() => {
    throw new Error('PAGE_SIZE 108.0 101.6 210.0 297.0')
  })
  await expect(
    submitPdf('LX610', new Uint8Array(), 'label', { lengthMm: 101.6 }, call)
  ).rejects.toThrow(/won’t take a 108.0 × 101.6 mm label.*Printing Preferences/)
})

test('submitPdf refuses lengths the printer cannot do', async () => {
  const { call, requests } = fakeHelper(() => ({ job: 1 }))
  await expect(
    submitPdf('LX610', new Uint8Array(), 'label', { lengthMm: 400 }, call)
  ).rejects.toThrow(/outside/)
  expect(requests).toEqual([])
})
