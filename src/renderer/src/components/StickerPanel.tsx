import { fixed, t } from '../../../core/i18n'
import { useState } from 'react'
import { fillCount, fullWidthArtHeight } from '../../../core/layout/pack'
import type { StickerSettings } from '../../../core/sticker'
import { footprintOf, sheetPicksSize, useStore } from '../store'
import { inToMm, mmToIn } from '../../../core/units'
import { Row, Section, Select, Slider } from './fields'
import { mm } from '../copy'
import { Icon } from './Icon'
import { turnDeg } from '../../../core/image/rotate'

const toHex = (rgb: [number, number, number]): string =>
  '#' + rgb.map((v) => v.toString(16).padStart(2, '0')).join('')
const fromHex = (hex: string): [number, number, number] =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number]

/** Settings for the selected sticker, or for all of them. */
export function StickerPanel(): React.JSX.Element | null {
  const { project, selected, built, updateSettings, setQty } = useStore()
  const [scope, setScope] = useState<'one' | 'all'>('one')
  const [unit, setUnit] = useState<'mm' | 'in'>('mm')
  const sticker = project.stickers.find((s) => s.id === selected) ?? project.stickers[0]
  if (!sticker) return null
  const s = sticker.settings
  const target = scope === 'all' ? 'all' : sticker.id
  const set = (partial: Partial<StickerSettings>): void => updateSettings(target, partial)
  const b = built.get(sticker.id)
  const first = b?.status === 'ok' ? b.pieces[0] : undefined
  const sizedBySheet = sheetPicksSize(project)
  const height = unit === 'mm' ? s.heightMm : mmToIn(s.heightMm)

  return (
    <Section title={scope === 'all' ? t('sticker.all') : sticker.name}>
      <div className="segmented wide" role="group" aria-label={t('sticker.scope')}>
        <button type="button" aria-pressed={scope === 'one'} onClick={() => setScope('one')}>
          {t('sticker.one')}
        </button>
        <button type="button" aria-pressed={scope === 'all'} onClick={() => setScope('all')}>
          {t('sticker.all')}
        </button>
      </div>
      <Row
        label={t('sticker.artHeight')}
        hint={sizedBySheet ? t('sticker.artHeightSheet') : t('sticker.artHeightHint')}
      >
        <input
          type="number"
          data-setting="heightMm"
          min={unit === 'mm' ? 5 : 0.2}
          step={unit === 'mm' ? 1 : 0.05}
          value={Number(height.toFixed(unit === 'mm' ? 1 : 2))}
          disabled={sizedBySheet}
          onChange={(e) => {
            const v = Number(e.target.value)
            if (v > 0) set({ heightMm: unit === 'mm' ? v : inToMm(v) })
          }}
        />
        <Select
          value={unit}
          options={[
            ['mm', t('unit.mm')],
            ['in', t('unit.in')]
          ]}
          onChange={setUnit}
        />
      </Row>
      {first && b?.status === 'ok' && b.pieces.length === 1 && !sizedBySheet && (
        <button
          type="button"
          className="button small"
          title={t('sticker.fullWidthHint')}
          onClick={() =>
            updateSettings(sticker.id, {
              heightMm:
                Math.floor(
                  fullWidthArtHeight(
                    s.heightMm,
                    { wMm: first.widthMm, hMm: first.heightMm },
                    s.rimMm + s.bleedMm,
                    project.page
                  ) * 10
                ) / 10
            })
          }
        >
          {t('sticker.fullWidth')}
        </button>
      )}
      {scope === 'one' && project.stickers.length > 1 && !sizedBySheet && (
        <button
          type="button"
          className="button small"
          onClick={() => updateSettings('all', { heightMm: s.heightMm })}
        >
          {t('sticker.sameHeight')}
        </button>
      )}
      <Row label={t('sticker.rotation')} hint={t('sticker.rotationHint')}>
        <Slider
          name="rotationDeg"
          value={s.rotationDeg}
          min={-180}
          max={180}
          step={1}
          onChange={(v) => set({ rotationDeg: v, turnLocked: true })}
          format={(v) => `${v}°`}
        />
      </Row>
      <div className="button-row">
        <button
          type="button"
          className="button small"
          aria-label={t('sticker.turnLeft90')}
          onClick={() => set({ rotationDeg: turnDeg(s.rotationDeg, -90), turnLocked: true })}
        >
          <Icon name="rotate-left" size={14} />
          {t('sticker.turnLeft')}
        </button>
        <button
          type="button"
          className="button small"
          aria-label={t('sticker.turnRight90')}
          onClick={() => set({ rotationDeg: turnDeg(s.rotationDeg, 90), turnLocked: true })}
        >
          <Icon name="rotate" size={14} />
          {t('sticker.turnRight')}
        </button>
      </div>
      <Row label={t('sticker.rim')}>
        <Slider
          name="rimMm"
          value={s.rimMm}
          min={0}
          max={6}
          step={0.25}
          onChange={(v) => set({ rimMm: v })}
          format={mm}
        />
      </Row>
      <Row label={t('sticker.rimColor')}>
        <Select
          value={s.rimFill.kind}
          options={[
            ['white', t('sticker.rimWhite')],
            ['color', t('sticker.rimCustom')],
            ['extend', t('sticker.rimExtend')]
          ]}
          onChange={(k) =>
            set({
              rimFill:
                k === 'color'
                  ? {
                      kind: 'color',
                      rgb: s.rimFill.kind === 'color' ? s.rimFill.rgb : [255, 255, 255]
                    }
                  : { kind: k }
            })
          }
        />
        {s.rimFill.kind === 'color' && (
          <input
            type="color"
            aria-label={t('sticker.rimColor')}
            value={toHex(s.rimFill.rgb)}
            onChange={(e) => set({ rimFill: { kind: 'color', rgb: fromHex(e.target.value) } })}
          />
        )}
      </Row>
      <Row label={t('sticker.bleed')}>
        <Slider
          name="bleedMm"
          value={s.bleedMm}
          min={0}
          max={2}
          step={0.25}
          onChange={(v) => set({ bleedMm: v })}
          format={mm}
        />
      </Row>
      <Row label={t('sticker.shape')}>
        <Select
          value={s.shape}
          options={[
            ['trace', t('sticker.shapeTrace')],
            ['circle', t('sticker.shapeCircle')],
            ['roundrect', t('sticker.shapeRoundRect')],
            ['square', t('sticker.shapeSquare')]
          ]}
          onChange={(v) => set({ shape: v })}
        />
      </Row>
      <Row label={t('sticker.smoothing')}>
        <Slider
          name="smoothing"
          value={s.smoothing}
          min={0}
          max={1}
          step={0.05}
          onChange={(v) => set({ smoothing: v })}
          format={(v) => `${Math.round(v * 100)}%`}
        />
      </Row>
      <Row label={t('sticker.corners')}>
        <Select
          value={s.corners}
          options={[
            ['rounded', t('sticker.cornersRounded')],
            ['sharp', t('sticker.cornersSharp')]
          ]}
          onChange={(v) => set({ corners: v })}
        />
      </Row>
      <Row
        label={t('sticker.pieces')}
        hint={project.layoutMode === 'sheet' ? t('sticker.piecesSheet') : undefined}
      >
        <Select
          value={project.layoutMode === 'sheet' ? 'join' : s.pieces}
          disabled={project.layoutMode === 'sheet'}
          options={[
            ['join', t('sticker.piecesJoin')],
            ['separate', t('sticker.piecesSeparate')]
          ]}
          onChange={(v) => set({ pieces: v })}
        />
      </Row>
      <Row label={t('sticker.holes')}>
        <Select
          value={s.fillHoles ? 'fill' : 'cut'}
          options={[
            ['fill', t('sticker.holesFill')],
            ['cut', t('sticker.holesCut')]
          ]}
          onChange={(v) => set({ fillHoles: v === 'fill' })}
        />
      </Row>
      <Row label={t('sticker.background')}>
        <Select
          value={s.background}
          options={[
            ['auto', t('sticker.backgroundAuto')],
            ['on', t('sticker.backgroundOn')],
            ['off', t('sticker.keep')]
          ]}
          onChange={(v) => set({ background: v })}
        />
      </Row>
      <Row label={t('sticker.oldBorder')}>
        <Select
          value={s.peel}
          options={[
            ['auto', t('sticker.oldBorderAuto')],
            ['off', t('sticker.keep')]
          ]}
          onChange={(v) => set({ peel: v })}
        />
      </Row>
      <Row label={t('sticker.edge')}>
        <Slider
          name="alphaThreshold"
          value={s.alphaThreshold}
          min={1}
          max={254}
          step={1}
          onChange={(v) => set({ alphaThreshold: v })}
          format={(v) => `${Math.round((v / 255) * 100)}%`}
        />
      </Row>
      <Row
        label={t('sticker.specks')}
        hint={first ? t('sticker.specksRemoved', { n: first.removedSpecks }) : undefined}
      >
        <Slider
          name="speckMinAreaMm2"
          value={s.speckMinAreaMm2}
          min={0}
          max={10}
          step={0.25}
          onChange={(v) => set({ speckMinAreaMm2: v })}
          format={(v) => t('value.mm2', { n: fixed(v, 2) })}
        />
      </Row>
      <Row
        label={t('sticker.tiny')}
        hint={
          first && s.dropTinyPieces
            ? t('sticker.tinyHintCount', { n: first.droppedPieces })
            : t('sticker.tinyHint')
        }
      >
        <input
          type="checkbox"
          data-setting="dropTinyPieces"
          checked={s.dropTinyPieces}
          onChange={(e) => set({ dropTinyPieces: e.target.checked })}
        />
        <span>{t('sticker.tinyDrop')}</span>
      </Row>
      {first && project.layoutMode === 'free' && (
        <button
          type="button"
          className="button small"
          onClick={() =>
            setQty(
              sticker.id,
              Math.max(
                1,
                fillCount(
                  {
                    wMm: first.widthMm,
                    hMm: first.heightMm,
                    shape: footprintOf(first),
                    fixedTurn: s.turnLocked
                  },
                  project.page
                )
              )
            )
          }
        >
          {t('sticker.fillLabel')}
        </button>
      )}
    </Section>
  )
}
