/**
 * icolor-queues: list the Windows print queues, which of them the app takes for an iColor 250 /
 * LX610, and what its driver makes of a label. Prints nothing and sends nothing.
 *   npm run icolor-queues -- [--queue name] [--length-in 4]
 */
import { parseArgs } from 'node:util'
import { PRINTABLE_WIDTH_MM } from '../core/printer/device'
import { inToMm } from '../core/units'
import { callHelper } from '../main/winHelper'
import { isIcolor, listQueues } from '../main/winspool'
import { log } from './log'

async function main(): Promise<void> {
  if (process.platform !== 'win32')
    throw new Error('this tool is for Windows; on a Mac use lpstat -v')
  const { values } = parseArgs({
    options: { queue: { type: 'string' }, 'length-in': { type: 'string', default: '4' } }
  })
  const queues = await listQueues()
  const lines = queues.map(
    (q) =>
      `${isIcolor(q) ? '[iColor] ' : ''}${q.name}: driver "${q.driver}", port ${q.port}, USB device ${q.device || '(none)'}, ${q.status}`
  )
  for (const l of lines) log.step(l)
  const lengthMm = inToMm(Number(values['length-in']))
  const chosen = queues.filter((q) => (values.queue ? q.name === values.queue : isIcolor(q)))
  if (chosen.length === 0)
    log.warn('no iColor 250 / LX610 queue found; name one with --queue to see its driver')
  for (const q of chosen) {
    const { driverVersion, caps } = await callHelper<{ driverVersion: number; caps: number[] }>({
      op: 'describe',
      queue: q.name,
      widthMm: PRINTABLE_WIDTH_MM,
      lengthMm
    })
    const [dpiX, dpiY, w, l, offX, offY, printW, printL] = caps
    const mm = (px: number, dpi: number): string => ((px / dpi) * 25.4).toFixed(2)
    const text = `${q.name}: driver type v${driverVersion}, ${dpiX} × ${dpiY} dpi; asked for ${PRINTABLE_WIDTH_MM} × ${lengthMm.toFixed(2)} mm, got ${mm(w, dpiX)} × ${mm(l, dpiY)} mm, printable ${mm(printW, dpiX)} × ${mm(printL, dpiY)} mm from ${mm(offX, dpiX)}, ${mm(offY, dpiY)}`
    log.ok(text)
    lines.push(text)
  }
  log.summary(lines)
}

main().catch((e: unknown) => {
  const msg = e instanceof Error ? e.message : String(e)
  log.error(msg)
  log.summary([`error: ${msg}`])
  process.exit(1)
})
