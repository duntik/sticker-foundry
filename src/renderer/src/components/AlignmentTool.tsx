import { fixed, t } from '../../../core/i18n'
import { useState } from 'react'
import { copyMaterial } from '../../../core/materials'
import {
  ALIGN_LENGTHS_IN,
  alignmentLabel,
  solveAlignment,
  type AlignReading,
  type CircleId
} from '../../../core/printer/alignTarget'
import { inchText, ipcErrorText, materialName, mm } from '../copy'
import { currentMaterial, useStore } from '../store'
import { Modal } from './Modal'

const CIRCLES: CircleId[] = [1, 2, 3]
const key = (L: number, id: number, side: 'top' | 'left'): string => `${L}-${id}-${side}`

/** How to read one circle: the top and left scales, with + and − marked as printed. */
function ReadingDiagram(): React.JSX.Element {
  return (
    <svg className="align-diagram" viewBox="0 0 160 120" role="img" aria-label={t('align.diagram')}>
      <circle className="d-art" cx="90" cy="64" r="40" />
      <circle className="d-cut" cx="90" cy="64" r="44" />
      <line x1="90" y1="8" x2="90" y2="40" className="d-ink" strokeWidth="1.5" />
      {[-12, -6, 0, 6, 12].map((d) => (
        <line
          key={d}
          x1={d === 0 ? 80 : 85}
          y1={24 + d}
          x2={d === 0 ? 100 : 95}
          y2={24 + d}
          className="d-ink"
          strokeWidth="1.2"
        />
      ))}
      <text x="104" y="12" fontSize="11" className="d-ink-text">
        −
      </text>
      <text x="104" y="44" fontSize="11" className="d-ink-text">
        +
      </text>
      <line x1="34" y1="64" x2="66" y2="64" className="d-ink" strokeWidth="1.5" />
      {[-12, -6, 0, 6, 12].map((d) => (
        <line
          key={d}
          x1={50 + d}
          y1={d === 0 ? 54 : 59}
          x2={50 + d}
          y2={d === 0 ? 74 : 69}
          className="d-ink"
          strokeWidth="1.2"
        />
      ))}
      <text x="26" y="86" fontSize="11" className="d-ink-text">
        −
      </text>
      <text x="66" y="86" fontSize="11" className="d-ink-text">
        +
      </text>
      <text x="112" y="24" fontSize="9" className="d-soft-text">
        {t('align.top')}
      </text>
      <text x="22" y="54" fontSize="9" className="d-soft-text">
        {t('align.left')}
      </text>
    </svg>
  )
}

/** Prints the 2/4/6 in alignment labels, takes the scale readings, and saves the solved calibration. */
export function AlignmentTool({ onClose }: { onClose: () => void }): React.JSX.Element {
  const { project, library, queue, saveMaterial } = useStore()
  const material = currentMaterial(project, library)
  const [step, setStep] = useState<'print' | 'read' | 'result'>('print')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [values, setValues] = useState<Record<string, string>>({})

  const readings: AlignReading[] = ALIGN_LENGTHS_IN.flatMap((L) =>
    CIRCLES.map((id) => ({
      lengthIn: L,
      id,
      topMm: Number(values[key(L, id, 'top')] || 0),
      leftMm: Number(values[key(L, id, 'left')] || 0)
    }))
  )
  const invalid = readings.some(
    (r) =>
      !Number.isFinite(r.topMm) ||
      !Number.isFinite(r.leftMm) ||
      Math.abs(r.topMm) > 5 ||
      Math.abs(r.leftMm) > 5
  )
  const solved = solveAlignment(material.calibration, readings)

  const print = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      const targets = ALIGN_LENGTHS_IN.map((L) => alignmentLabel(L))
      await window.icolor.send({
        queue,
        labels: targets.map((t) => t.label),
        stickers: targets.flatMap((t) => [...t.stickers].map(([id, built]) => ({ id, built }))),
        material,
        project: { mode: 'print+cut', copies: 1, colorMode: 'material' }
      })
      setStep('read')
    } catch (e) {
      setError(ipcErrorText(e))
    } finally {
      setBusy(false)
    }
  }

  const save = (): void => {
    const base = material.builtIn
      ? copyMaterial({ ...material, name: materialName(material) }, t('material.suffixAligned'))
      : material
    void saveMaterial({ ...base, calibration: solved, calibrated: true })
    onClose()
  }

  const c = material.calibration
  const rows: [string, string, string][] = [
    [t('align.acrossOffset'), mm(c.offsetXmm, 2), mm(solved.offsetXmm, 2)],
    [t('align.acrossStretch'), fixed(c.scaleX, 4), fixed(solved.scaleX, 4)],
    [t('align.alongStretch'), fixed(c.scaleY, 4), fixed(solved.scaleY, 4)],
    [t('align.alongPivot'), mm(c.anchorYmm, 1), mm(solved.anchorYmm, 1)],
    [t('align.alongOffset'), mm(c.offsetYmm, 2), mm(solved.offsetYmm, 2)]
  ]

  return (
    <Modal titleId="align-title" onClose={onClose} wide>
      <h2 id="align-title">{t('align.title')}</h2>
      <p className="modal-sub">{materialName(material)}</p>
      <ol className="steps" aria-label={t('align.steps')}>
        {(['print', 'read', 'result'] as const).map((st, i) => (
          <li key={st} aria-current={step === st ? 'step' : undefined}>
            <span className="step-num">{i + 1}</span>
            {st === 'print'
              ? t('align.stepPrint')
              : st === 'read'
                ? t('align.stepRead')
                : t('align.stepSave')}
          </li>
        ))}
      </ol>
      {step === 'print' && (
        <>
          <p>{t('align.intro')}</p>
          {!queue && <p className="status error">{t('align.choosePrinter')}</p>}
          {error && <p className="status error">{error}</p>}
          <div className="modal-actions">
            <button type="button" className="button" onClick={onClose}>
              {t('common.cancel')}
            </button>
            <button type="button" className="button" onClick={() => setStep('read')}>
              {t('align.alreadyPrinted')}
            </button>
            <button
              type="button"
              className="button primary"
              disabled={busy || !queue}
              onClick={() => void print()}
            >
              {busy ? t('align.printing') : t('align.print')}
            </button>
          </div>
        </>
      )}
      {step === 'read' && (
        <>
          <div className="align-howto">
            <ReadingDiagram />
            <p>
              {t('align.howto')
                .split('*')
                .map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part))}
            </p>
          </div>
          <table className="align-table">
            <thead>
              <tr>
                <th />
                {CIRCLES.map((id) => (
                  <th key={id} colSpan={2}>
                    {t('align.circle', { n: id })}
                  </th>
                ))}
              </tr>
              <tr>
                <th />
                {CIRCLES.map((id) => [
                  <th key={`${id}t`}>{t('align.top')}</th>,
                  <th key={`${id}l`}>{t('align.left')}</th>
                ])}
              </tr>
            </thead>
            <tbody>
              {ALIGN_LENGTHS_IN.map((L) => (
                <tr key={L}>
                  <th scope="row">{t('align.labelLength', { length: inchText(L) })}</th>
                  {CIRCLES.map((id) =>
                    (['top', 'left'] as const).map((side) => (
                      <td key={`${id}${side}`}>
                        <input
                          type="number"
                          step={0.25}
                          min={-5}
                          max={5}
                          placeholder="0"
                          aria-label={t(side === 'top' ? 'align.readingTop' : 'align.readingLeft', {
                            length: inchText(L),
                            n: id
                          })}
                          data-reading={key(L, id, side)}
                          value={values[key(L, id, side)] ?? ''}
                          onChange={(e) =>
                            setValues((v) => ({ ...v, [key(L, id, side)]: e.target.value }))
                          }
                        />
                      </td>
                    ))
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {invalid && <p className="status error">{t('align.invalid')}</p>}
          <div className="modal-actions">
            <button type="button" className="button" onClick={() => setStep('print')}>
              {t('common.back')}
            </button>
            <button
              type="button"
              className="button primary"
              disabled={invalid}
              onClick={() => setStep('result')}
            >
              {t('align.solve')}
            </button>
          </div>
        </>
      )}
      {step === 'result' && (
        <>
          <table className="cal-table">
            <thead>
              <tr>
                <th />
                <th>{t('align.now')}</th>
                <th>{t('align.new')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(([name, now, next]) => (
                <tr key={name}>
                  <td>{name}</td>
                  <td>{now}</td>
                  <td>{next}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="note">{t('align.after')}</p>
          <div className="modal-actions">
            <button type="button" className="button" onClick={() => setStep('read')}>
              {t('common.back')}
            </button>
            <button type="button" className="button primary" onClick={save}>
              {t(material.builtIn ? 'align.saveCopy' : 'align.saveTo', {
                name: materialName(material)
              })}
            </button>
          </div>
        </>
      )}
    </Modal>
  )
}
