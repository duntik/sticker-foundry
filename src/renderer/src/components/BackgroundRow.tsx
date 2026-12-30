import { t } from '../../../core/i18n'
import { mm } from '../copy'
import { useRef } from 'react'
import { IMAGE_ACCEPT } from '../../../shared/images'
import { BACKGROUND_BLEED_MM, useStore } from '../store'
import { Row } from './fields'

/** Picks the image printed across every label, behind the stickers. */
export function BackgroundRow(): React.JSX.Element {
  const background = useStore((s) => s.project.background)
  const setBackground = useStore((s) => s.setBackground)
  const input = useRef<HTMLInputElement>(null)
  return (
    <Row
      label={t('layout.background')}
      hint={
        background
          ? t('layout.backgroundSet', { name: background.name, bleed: mm(BACKGROUND_BLEED_MM, 0) })
          : t('layout.backgroundHint')
      }
    >
      <button type="button" className="button small" onClick={() => input.current?.click()}>
        {background ? t('layout.change') : t('layout.chooseImage')}
      </button>
      {background && (
        <button type="button" className="button small" onClick={() => void setBackground(null)}>
          {t('common.remove')}
        </button>
      )}
      <input
        ref={input}
        type="file"
        data-background-image
        accept={IMAGE_ACCEPT}
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) await setBackground({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })
        }}
      />
    </Row>
  )
}
