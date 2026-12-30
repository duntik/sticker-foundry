import { t } from '../../../core/i18n'
import { MAX_LENGTH_MM, MIN_LENGTH_MM } from '../../../core/printer/device'
import { inToMm, mmToIn } from '../../../core/units'
import { inches, inchText } from '../copy'
import { useStore } from '../store'
import type { SheetStyle } from '../../../core/layout/sheet'
import { BackgroundRow } from './BackgroundRow'
import { Row, Section, Select } from './fields'

const QUICK_IN = [4, 6, 8, 12]

const styles = (): [SheetStyle, string][] => [
  ['auto', t('sheet.auto')],
  ['grid-2', t('sheet.across2')],
  ['grid-3', t('sheet.across3')]
]

/** Sheet mode: one of each image on sheets of a chosen length. */
export function SheetPanel(): React.JSX.Element {
  const { project, setSheet, sheet, layout } = useStore()
  const sh = project.sheet
  const lengthIn = mmToIn(sh.lengthMm)
  return (
    <Section title={t('sheet.title')}>
      <div className="segmented wide" role="group" aria-label={t('sheet.layout')}>
        {styles().map(([style, label]) => (
          <button
            key={style}
            type="button"
            aria-pressed={sh.style === style}
            onClick={() => setSheet({ style })}
          >
            {label}
          </button>
        ))}
      </div>
      <BackgroundRow />
      <Row label={t('sheet.length')}>
        <span className="chips">
          {QUICK_IN.map((i) => (
            <button
              key={i}
              type="button"
              className="chip"
              aria-pressed={Math.abs(lengthIn - i) < 0.01}
              onClick={() => setSheet({ lengthMm: inToMm(i) })}
            >
              {inchText(i)}
            </button>
          ))}
        </span>
        <input
          type="number"
          aria-label={t('sheet.lengthCustom')}
          min={mmToIn(MIN_LENGTH_MM)}
          max={mmToIn(MAX_LENGTH_MM)}
          step={0.25}
          value={Number(lengthIn.toFixed(2))}
          onChange={(e) => {
            const v = Number(e.target.value)
            if (inToMm(v) >= MIN_LENGTH_MM && inToMm(v) <= MAX_LENGTH_MM)
              setSheet({ lengthMm: inToMm(v) })
          }}
        />
        <span className="unit">{t('unit.in')}</span>
      </Row>
      {sh.style === 'auto' && (
        <Row label={t('sheet.size')}>
          <Select
            value={sh.sizing}
            options={[
              ['auto', t('sheet.sizeAuto')],
              ['fixed', t('sheet.sizeFixed')]
            ]}
            onChange={(v) => setSheet({ sizing: v })}
          />
        </Row>
      )}
      {sh.style === 'auto' && sh.sizing === 'auto' && (
        <Row label={t('sheet.smallest')}>
          <input
            type="number"
            min={0.25}
            max={6}
            step={0.05}
            value={Number(mmToIn(sh.minSizeMm).toFixed(2))}
            onChange={(e) =>
              setSheet({ minSizeMm: inToMm(Math.max(0.25, Number(e.target.value))) })
            }
          />
          <span className="unit">{t('unit.in')}</span>
        </Row>
      )}
      {sh.style === 'auto' && (
        <Row label={t('sheet.rotation')}>
          <input
            type="checkbox"
            checked={sh.allowRotate}
            onChange={(e) => setSheet({ allowRotate: e.target.checked })}
          />
          <span>{t('sheet.allowTurn')}</span>
        </Row>
      )}
      <Row label={t('sheet.fill')}>
        <input
          type="checkbox"
          checked={sh.repeatToFill}
          onChange={(e) => setSheet({ repeatToFill: e.target.checked })}
        />
        <span>{t('sheet.repeat')}</span>
      </Row>
      <p className="readout">
        {[
          sheet?.sizeMm && t('sheet.about', { size: inchText(mmToIn(sheet.sizeMm), 1) }),
          sheet?.grid &&
            t('sheet.grid', {
              n: sheet.grid.perSheet,
              w: inches(sheet.grid.wMm),
              h: inches(sheet.grid.hMm)
            }),
          t('sheet.sheets', { count: layout.labels.length })
        ]
          .filter(Boolean)
          .join(', ')}
      </p>
    </Section>
  )
}
