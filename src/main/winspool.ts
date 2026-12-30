import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fixed, t, type MessageKey } from '../core/i18n'
import { MAX_LENGTH_MM, MIN_LENGTH_MM, PRINTABLE_WIDTH_MM } from '../core/printer/device'
import { mmToIn } from '../core/units'
import type { QueueInfo, QueueStatus } from '../shared/api'
import { QueueError, type PdfOptions } from './cups'
import { callHelper, type HelperCall } from './winHelper'

/** A Windows queue. `device` is what a USB printer calls itself, e.g. "PrimeraLX610" (empty if unknown). */
export interface WinQueue {
  name: string
  driver: string
  port: string
  device: string
  status: string
}

const ICOLOR = /icolor[\s_-]*250|LX[\s_-]*610/i

/** Stickers are built at 600 dpi, so labels are drawn at that too. */
const LABEL_DPI = 600

export const isIcolor = (q: WinQueue): boolean =>
  [q.device, q.driver, q.name].some((s) => ICOLOR.test(s))

export const listQueues = async (call: HelperCall = callHelper): Promise<WinQueue[]> =>
  (await call<{ queues: WinQueue[] }>({ op: 'queues' })).queues

/**
 * The queues for an iColor 250 / LX610, known by USB device, driver or queue name. Setting the
 * ICOLOR_QUEUE environment variable names the queue to use instead, for a printer that goes by
 * some other name.
 */
export async function findQueues(
  call: HelperCall = callHelper,
  only = process.env.ICOLOR_QUEUE
): Promise<QueueInfo[]> {
  return (await listQueues(call))
    .filter((q) => (only ? q.name === only : isIcolor(q)))
    .map((q) => ({ name: q.name, uri: q.port, enabled: !/\bPaused\b/.test(q.status) }))
}

/** Printer and job states that need someone at the printer, and what to say about them. */
const PROBLEMS: [RegExp, MessageKey][] = [
  [/Offline/, 'printer.offline'],
  [/PaperOut/, 'printer.paperOut'],
  [/PaperJam/, 'printer.paperJam'],
  [/PaperProblem/, 'printer.paperProblem'],
  [/DoorOpen/, 'printer.doorOpen'],
  [/NoToner/, 'printer.noInk'],
  [/UserIntervention/, 'printer.attention'],
  [/Error|Blocked/, 'printer.error']
]

export async function queueState(
  name: string,
  call: HelperCall = callHelper
): Promise<QueueStatus> {
  let r: { status: string; jobs: string[] }
  try {
    r = await call({ op: 'state', queue: name })
  } catch (e) {
    return { state: 'unknown', message: e instanceof Error ? e.message : String(e) }
  }
  if (/\bPaused\b/.test(r.status)) return { state: 'disabled', message: '' }
  const all = [r.status, ...r.jobs].join(', ')
  const problem = PROBLEMS.find(([re]) => re.test(all))
  if (problem) return { state: 'error', message: t(problem[1]) }
  if (r.jobs.length > 0 || /Printing|Processing|Busy/.test(r.status))
    return { state: 'printing', message: '' }
  return { state: 'idle', message: '' }
}

const local = (n: string): string => fixed(Number(n), 1)

const asQueueError = (e: unknown): QueueError =>
  new QueueError(e instanceof Error ? e.message : String(e))

/** Sends bytes straight to the printer, past the driver. Returns the job id. */
export async function submitRaw(
  name: string,
  bytes: Uint8Array,
  title: string,
  call: HelperCall = callHelper
): Promise<string> {
  try {
    const data = Buffer.from(bytes).toString('base64')
    return String((await call<{ job: number }>({ op: 'raw', queue: name, title, data })).job)
  } catch (e) {
    throw asQueueError(e)
  }
}

/**
 * Prints a one-page PDF through the installed driver, at exactly the label's size. Color matching,
 * quality and saturation are the driver's private settings on Windows, so they come from the
 * printer's Printing Preferences, not from `opts`.
 */
export async function submitPdf(
  name: string,
  pdf: Uint8Array,
  title: string,
  opts: Pick<PdfOptions, 'lengthMm'>,
  call: HelperCall = callHelper
): Promise<string> {
  const { lengthMm } = opts
  if (!(lengthMm >= MIN_LENGTH_MM && lengthMm <= MAX_LENGTH_MM))
    throw new QueueError(
      `Label length ${lengthMm} mm is outside ${MIN_LENGTH_MM}-${MAX_LENGTH_MM} mm`
    )
  const dir = await mkdtemp(join(tmpdir(), 'icolor-'))
  try {
    const path = join(dir, 'label.pdf')
    await writeFile(path, pdf)
    const { job } = await call<{ job: number }>({
      op: 'pdf',
      queue: name,
      title,
      path,
      widthMm: PRINTABLE_WIDTH_MM,
      lengthMm,
      widthPx: Math.round(mmToIn(PRINTABLE_WIDTH_MM) * LABEL_DPI),
      heightPx: Math.round(mmToIn(lengthMm) * LABEL_DPI)
    })
    return String(job)
  } catch (e) {
    const size = /^PAGE_SIZE (\S+) (\S+) (\S+) (\S+)$/.exec(e instanceof Error ? e.message : '')
    if (size)
      throw new QueueError(
        t('printer.pageSize', {
          w: local(size[1]),
          l: local(size[2]),
          gotW: local(size[3]),
          gotL: local(size[4])
        })
      )
    throw asQueueError(e)
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {})
  }
}
