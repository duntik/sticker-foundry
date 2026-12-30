import { t } from '../../../core/i18n'
import { useState } from 'react'
import { copyMaterial, isUncalibrated, type Material } from '../../../core/materials'
import type { Project } from '../../../core/project/schema'
import { allMaterials, currentMaterial, useStore } from '../store'
import { untestedKnife } from '../../../core/printer/cutjob'
import { IS_WINDOWS, materialName } from '../copy'
import { AlignmentTool } from './AlignmentTool'
import { Icon } from './Icon'
import { Row, Section, Select, Slider } from './fields'

const colorModes = (): [Project['colorMode'], string][] => [
  ['BestForPhotos', t('material.colorPhotos')],
  ['BestForGraphics', t('material.colorGraphics')],
  ['material', t('material.colorMatch')],
  ['LinearTable', t('material.colorNone')]
]

/** Material (paper, ink, cut settings, calibration), color mode and print quality. */
export function MaterialPanel(): React.JSX.Element {
  const { project, library, update, saveMaterial } = useStore()
  const m = currentMaterial(project, library)
  const [aligning, setAligning] = useState(false)
  const copy = (suffix: string): Material => copyMaterial({ ...m, name: materialName(m) }, suffix)
  /** Built-in materials are read-only: the first edit makes the user's own copy. */
  const edit = (partial: Partial<Material>): void =>
    void saveMaterial({ ...(m.builtIn ? copy(t('material.suffixEdited')) : m), ...partial })
  return (
    <Section title={t('material.title')} open={false}>
      <Row label={t('material.title')}>
        <Select
          name="material"
          value={m.id}
          options={allMaterials(project, library).map(
            (x) => [x.id, materialName(x)] as [string, string]
          )}
          onChange={(id) => update({ materialId: id })}
        />
      </Row>
      {isUncalibrated(m) && <p className="chip-note">{t('material.notAligned')}</p>}
      {!m.builtIn && (
        <Row label={t('material.name')}>
          <input type="text" value={m.name} onChange={(e) => edit({ name: e.target.value })} />
        </Row>
      )}
      {IS_WINDOWS ? (
        <p className="note">{t('material.driverSettings')}</p>
      ) : (
        <>
          <Row label={t('material.color')}>
            <Select
              value={project.colorMode}
              options={colorModes()}
              onChange={(v) => update({ colorMode: v })}
            />
          </Row>
          <Row label={t('material.quality')}>
            <Select
              value={String(m.quality)}
              options={[
                ['1', t('material.draft')],
                ['2', t('material.normal')],
                ['3', t('material.high')],
                ['4', t('material.best')]
              ]}
              onChange={(v) => edit({ quality: Number(v) as Material['quality'] })}
            />
          </Row>
          <Row label={t('material.saturation')}>
            <Slider
              name="saturation"
              value={m.saturation}
              min={60}
              max={100}
              step={1}
              onChange={(v) => edit({ saturation: v })}
              format={(v) => String(v)}
            />
          </Row>
        </>
      )}
      <Row label={t('material.force')}>
        <input
          type="number"
          min={1}
          max={60}
          value={m.cut.force}
          onChange={(e) =>
            edit({
              cut: {
                ...m.cut,
                force: Math.min(60, Math.max(1, Math.round(Number(e.target.value)) || m.cut.force))
              }
            })
          }
        />
      </Row>
      <Row label={t('material.speed')}>
        <input
          type="number"
          min={1}
          max={60}
          value={m.cut.speed}
          onChange={(e) =>
            edit({
              cut: {
                ...m.cut,
                speed: Math.min(60, Math.max(1, Math.round(Number(e.target.value)) || m.cut.speed))
              }
            })
          }
        />
      </Row>
      {untestedKnife(m.cut).length > 0 && (
        <p className="note warn" data-untested-knife>
          <Icon name="warn" size={12} />
          {t('material.untested')}
        </p>
      )}
      <div className="button-row">
        <button
          type="button"
          className="button small"
          onClick={() => void saveMaterial(copy(t('material.suffixCopy')))}
        >
          {t('material.duplicate')}
        </button>
        <button type="button" className="button small" onClick={() => setAligning(true)}>
          {t('material.align')}
        </button>
      </div>
      {aligning && <AlignmentTool onClose={() => setAligning(false)} />}
    </Section>
  )
}
