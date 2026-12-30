import { create } from 'zustand'
import { t } from '../../core/i18n'
import type { QueueInfo, QueueStatus, SendRequest } from '../../shared/api'
import { ipcErrorText } from './copy'
import { builtPieces } from './pieces'
import { backgroundOf, currentMaterial, useStore } from './store'

interface PrintingState {
  /** Null until the first look for printers is done. */
  queues: QueueInfo[] | null
  status: QueueStatus | null
  /** A job is being sent. */
  busy: boolean
  result: { ok: boolean; text: string } | null
  /** Looks for printers, and picks the first enabled one if none is chosen. */
  findQueues(): Promise<void>
  /** Sends a job; the outcome is in `result` and returned. */
  send(job: SendRequest): Promise<{ ok: boolean; text: string }>
}

export const usePrinting = create<PrintingState>((set, get) => ({
  queues: null,
  status: null,
  busy: false,
  result: null,

  async findQueues() {
    try {
      const queues = await window.icolor.queues()
      set({ queues })
      const { queue, setQueue } = useStore.getState()
      if (!queue) setQueue((queues.find((q) => q.enabled) ?? queues[0])?.name ?? '')
    } catch {
      set({ queues: [] })
    }
  },

  async send(job) {
    set({ busy: true, result: null })
    let result: { ok: boolean; text: string }
    try {
      const { jobs } = await window.icolor.send(job)
      const count = job.labels.length * job.project.copies
      result = { ok: true, text: t('print.sent', { count, queue: job.queue, jobs: jobs.length }) }
    } catch (e) {
      const message = get().status?.message
      result = {
        ok: false,
        text: `${ipcErrorText(e)}${message ? ` ${t('print.printerSays', { message })}` : ''}`
      }
    }
    set({ busy: false, result })
    return result
  }
}))

/** Why the project can't be printed right now, or null when it can. */
export function printBlocker(
  s: Pick<ReturnType<typeof useStore.getState>, 'project' | 'built' | 'layout' | 'queue'>
): string | null {
  if (!s.queue) return t('print.choosePrinter')
  const builds = s.project.stickers.map((x) => s.built.get(x.id)?.status)
  if (builds.includes('building')) return t('print.preparing')
  if (s.layout.labels.length === 0) return t('print.noImages')
  if (s.layout.unplaceable.length > 0) return t('print.dontFit')
  const failed = builds.filter((b) => b === 'error').length
  return failed > 0 ? t('print.failed', { count: failed }) : null
}

/** The project as a print job, as it is now. */
export function printJob(): SendRequest {
  const { project, layout, built, queue, library, images } = useStore.getState()
  const pieces = builtPieces(built)
  const used = new Set(layout.labels.flatMap((l) => l.placed.map((p) => p.stickerId)))
  return {
    queue,
    labels: layout.labels,
    stickers: [...used].map((id) => ({ id, built: pieces.get(id)! })),
    material: currentMaterial(project, library),
    project: { mode: project.mode, copies: project.copies, colorMode: project.colorMode },
    background: backgroundOf(project, images)
  }
}
