import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { decode } from 'fast-png'
import { PDFDocument, rgb } from 'pdf-lib'
import { afterAll, describe, expect, test } from 'vitest'
import { buildCutJob, DEFAULT_CUT } from '../../src/core/printer/cutjob'
import { callHelper } from '../../src/main/winHelper'
import { listQueues, submitPdf } from '../../src/main/winspool'

// The real helper on a real Windows spooler. Output goes to files; no printer is involved.
describe.runIf(process.platform === 'win32')('Windows printing helper', { timeout: 30_000 }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'icolor-test-'))
  afterAll(() => rmSync(dir, { recursive: true, force: true }))
  const PDF_QUEUE = 'Microsoft Print to PDF'

  /** A 4.25 × 2 in page with a red 1 × 0.5 in box in its top-left corner. */
  async function labelPdf(): Promise<Uint8Array> {
    const doc = await PDFDocument.create()
    doc.addPage([306, 144]).drawRectangle({
      x: 0,
      y: 108,
      width: 72,
      height: 36,
      color: rgb(1, 0, 0)
    })
    return doc.save()
  }

  test('a PDF label is drawn upright at exactly the asked size', async () => {
    const path = join(dir, 'label.pdf')
    const output = join(dir, 'label.png')
    writeFileSync(path, await labelPdf())
    await callHelper({ op: 'render', path, output, widthPx: 2550, heightPx: 1200 })
    const png = decode(readFileSync(output))
    expect([png.width, png.height]).toEqual([2550, 1200])
    const at = (x: number, y: number): number[] => {
      const i = (y * png.width + x) * png.channels
      return [...png.data.slice(i, i + 3)]
    }
    expect(at(5, 5)).toEqual([255, 0, 0])
    expect(at(595, 295)).toEqual([255, 0, 0])
    expect(at(605, 295)).toEqual([255, 255, 255])
    expect(at(595, 305)).toEqual([255, 255, 255])
  })

  test('a cut job reaches the port byte for byte', async (t) => {
    if (!(await listQueues()).some((q) => q.name === PDF_QUEUE)) t.skip()
    const square = [
      { x: 30, y: 10 },
      { x: 70, y: 10 },
      { x: 70, y: 40 },
      { x: 30, y: 40 }
    ]
    const job = buildCutJob([square], { lengthMm: 50.8, widthMm: 107.95 }, DEFAULT_CUT)
    const output = join(dir, 'cut.prn')
    const data = Buffer.from(job).toString('base64')
    await callHelper({ op: 'raw', queue: PDF_QUEUE, title: 'test cut', data, output })
    await expect
      .poll(() => readFileSync(output).equals(Buffer.from(job)), { timeout: 10_000 })
      .toBe(true)
  })

  test('a driver that swaps in another page size is refused before anything prints', async (t) => {
    if (!(await listQueues()).some((q) => q.name === PDF_QUEUE)) t.skip()
    await expect(
      submitPdf(PDF_QUEUE, await labelPdf(), 'test label', { lengthMm: 50.8 })
    ).rejects.toThrow(/won’t take a 108.0 × 50.8 mm label/)
  })

  test('an error is reported and the helper keeps working', async () => {
    await expect(callHelper({ op: 'state', queue: 'no such queue' })).rejects.toThrow()
    expect(Array.isArray(await listQueues())).toBe(true)
  })
})
