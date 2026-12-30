import { t } from '../../../core/i18n'
import { fileName } from '../copy'
import { useStore } from '../store'
import { Modal } from './Modal'

/** Asks before New, Open or closing throws away unsaved work. */
export function UnsavedChanges(): React.JSX.Element | null {
  const pending = useStore((s) => s.pendingDiscard)
  const path = useStore((s) => s.path)
  const resolve = useStore((s) => s.resolveDiscard)
  if (!pending) return null
  return (
    <Modal titleId="unsaved-title" onClose={() => void resolve('cancel')}>
      <h2 id="unsaved-title">
        {path ? t('unsaved.title', { name: fileName(path) }) : t('unsaved.titleNew')}
      </h2>
      <p>{t('unsaved.body')}</p>
      <div className="modal-actions">
        <button type="button" className="button" onClick={() => void resolve('discard')}>
          {t('unsaved.dont')}
        </button>
        <span className="modal-actions-gap" />
        <button type="button" className="button" onClick={() => void resolve('cancel')}>
          {t('common.cancel')}
        </button>
        <button type="button" className="button primary" onClick={() => void resolve('save')}>
          {t('common.save')}
        </button>
      </div>
    </Modal>
  )
}
