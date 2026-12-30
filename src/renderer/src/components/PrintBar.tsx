import { useEffect, useRef } from 'react'
import { t, type MessageKey } from '../../../core/i18n'
import type { QueueStatus } from '../../../shared/api'
import type { Project } from '../../../core/project/schema'
import { IS_WINDOWS } from '../copy'
import { printBlocker, printJob, usePrinting } from '../printing'
import { useStore } from '../store'
import { Select } from './fields'
import { Icon } from './Icon'
import { MODES } from './printModes'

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
  const { project, layout, update, built, queue, setQueue } = useStore()
  const { queues, status, busy, result, findQueues, send } = usePrinting()
  const dock = useDockHeight()

  useEffect(() => void findQueues(), [findQueues])

  useEffect(() => {
    if (!queue) return
    let alive = true
    const poll = (): void =>
      void window.icolor
        .queueState(queue)
        .catch(() => null)
        .then((status) => alive && usePrinting.setState({ status }))
    poll()
    const t = setInterval(poll, 5000)
    return () => {
      alive = false
      clearInterval(t)
    }
  }, [queue])

  const blocked = printBlocker({ project, built, layout, queue })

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
          onClick={() => void send(printJob())}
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
