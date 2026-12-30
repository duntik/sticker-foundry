import { t, type MessageKey } from '../../../core/i18n'
import { useEffect, useRef, useState } from 'react'
import type { QueueInfo, QueueStatus } from '../../../shared/api'
import type { Project } from '../../../core/project/schema'
import { backgroundOf, currentMaterial, useStore } from '../store'
import { IS_WINDOWS, ipcErrorText } from '../copy'
import { usePieces } from '../pieces'
import { Select } from './fields'
import { Icon } from './Icon'

/** Each job mode: its name in the Job menu, and the send button's label. */
const MODES = {
  'print+cut': { option: 'print.printCut', action: 'print.doPrintCut' },
  print: { option: 'print.printOnly', action: 'print.doPrint' },
  cut: { option: 'print.cutOnly', action: 'print.doCut' }
} as const satisfies Record<Project['mode'], { option: MessageKey; action: MessageKey }>
const modeOptions = (): [Project['mode'], string][] =>
  (Object.keys(MODES) as Project['mode'][]).map((k) => [k, t(MODES[k].option)])

const STATE_TEXT = {
  idle: 'print.stateIdle',
  printing: 'print.statePrinting',
  error: 'print.stateError',
  disabled: IS_WINDOWS ? 'print.statePausedWindows' : 'print.statePausedMac',
  unknown: 'print.stateUnknown'
} as const satisfies Record<QueueStatus['state'], MessageKey>

/** Keeps --dock-h on the workspace equal to the dock's height, so the mat can scroll its last label clear of it. */
function useDockHeight(): React.RefObject<HTMLElement | null> {
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    const el = ref.current
    const host = el?.parentElement
    if (!el || !host) return
    const ro = new ResizeObserver(() => host.style.setProperty('--dock-h', `${el.offsetHeight}px`))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return ref
}

/** Mode, copies, printer queue, the send button, and the queue's status. */
export function PrintBar(): React.JSX.Element {
  const { project, layout, update, built, queue, setQueue, library, images } = useStore()
  const pieces = usePieces()
  const [queues, setQueues] = useState<QueueInfo[] | null>(null)
  const [status, setStatus] = useState<QueueStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null)
  const dock = useDockHeight()

  useEffect(() => {
    window.icolor
      .queues()
      .then((q) => {
        setQueues(q)
        const enabled = q.filter((x) => x.enabled)
        if (!useStore.getState().queue) setQueue(enabled[0]?.name ?? q[0]?.name ?? '')
      })
      .catch(() => setQueues([]))
  }, [setQueue])

  useEffect(() => {
    if (!queue) return
    let alive = true
    const poll = (): void =>
      void window.icolor
        .queueState(queue)
        .then((s) => alive && setStatus(s))
        .catch(() => alive && setStatus(null))
    poll()
    const t = setInterval(poll, 5000)
    return () => {
      alive = false
      clearInterval(t)
    }
  }, [queue])

  const building = [...built.values()].some((b) => b.status === 'building')
  const failed = project.stickers.filter((s) => built.get(s.id)?.status === 'error').length
  const blocked = !queue
    ? t('print.choosePrinter')
    : building
      ? t('print.preparing')
      : layout.labels.length === 0
        ? t('print.noImages')
        : layout.unplaceable.length > 0
          ? t('print.dontFit')
          : failed > 0
            ? t('print.failed', { count: failed })
            : null
  const send = async (): Promise<void> => {
    setBusy(true)
    setResult(null)
    try {
      const used = new Set(layout.labels.flatMap((l) => l.placed.map((p) => p.stickerId)))
      const stickers = [...used].map((id) => ({ id, built: pieces.get(id)! }))
      const r = await window.icolor.send({
        queue,
        labels: layout.labels,
        stickers,
        material: currentMaterial(project, library),
        project: { mode: project.mode, copies: project.copies, colorMode: project.colorMode },
        background: backgroundOf(project, images)
      })
      const n = layout.labels.length * project.copies
      setResult({
        ok: true,
        text: t('print.sent', { count: n, queue, jobs: r.jobs.length })
      })
    } catch (e) {
      setResult({
        ok: false,
        text: `${ipcErrorText(e)}${status?.message ? ` ${t('print.printerSays', { message: status.message })}` : ''}`
      })
    } finally {
      setBusy(false)
    }
  }

  const printerText =
    status &&
    t(STATE_TEXT[status.state]) +
      (status.state !== 'unknown' && status.message ? `: ${status.message}` : '')

  return (
    <footer className="print-bar" ref={dock}>
      <div className="dock">
        <div className="print-controls">
          <label className="dock-field">
            <span className="dock-label">{t('print.job')}</span>
            <Select
              value={project.mode}
              options={modeOptions()}
              onChange={(v) => update({ mode: v })}
            />
          </label>
          <label className="dock-field">
            <span className="dock-label">{t('print.copies')}</span>
            <input
              type="number"
              min={1}
              max={99}
              value={project.copies}
              onChange={(e) =>
                update({ copies: Math.max(1, Math.round(Number(e.target.value) || 1)) })
              }
            />
          </label>
          <label className="dock-field printer">
            <span className="dock-label">{t('print.printer')}</span>
            {queues && queues.length > 0 ? (
              <select
                aria-label={t('print.printer')}
                value={queue}
                onChange={(e) => setQueue(e.target.value)}
              >
                {queues.map((q) => (
                  <option key={q.name} value={q.name}>
                    {q.enabled ? q.name : t('print.pausedName', { name: q.name })}
                  </option>
                ))}
              </select>
            ) : (
              <span className="status">
                {queues
                  ? t(IS_WINDOWS ? 'print.noneWindows' : 'print.noneMac')
                  : t('print.looking')}
              </span>
            )}
          </label>
        </div>
        <button
          type="button"
          className="send"
          data-send
          disabled={busy || blocked !== null}
          title={blocked ?? undefined}
          onClick={() => void send()}
        >
          <span>{busy ? t('print.sending') : t(MODES[project.mode].action)}</span>
          <span className="send-mark" aria-hidden="true">
            <Icon name="cut" size={16} />
          </span>
        </button>
      </div>
      <div className="print-status" aria-live="polite">
        {result && <span className={result.ok ? 'status ok' : 'status error'}>{result.text}</span>}
        {!result && blocked && queue && <span className="status">{blocked}</span>}
        {!result && !blocked && printerText && (
          <span className={/disabled|error/.test(status?.state ?? '') ? 'status error' : 'status'}>
            {printerText}
          </span>
        )}
      </div>
    </footer>
  )
}
