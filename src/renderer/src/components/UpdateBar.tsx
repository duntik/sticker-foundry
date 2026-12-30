import { t } from '../../../core/i18n'
import { useEffect, useState } from 'react'
import { Icon } from './Icon'

/** Offers a restart once an update has downloaded; never restarts by itself. */
export function UpdateBar(): React.JSX.Element | null {
  const [version, setVersion] = useState<string | null>(null)
  const [blocked, setBlocked] = useState(false)
  useEffect(() => window.icolor.onUpdateReady(setVersion), [])
  if (!version) return null
  return (
    <div className="update-bar" role="status">
      <span className="update-text">
        {blocked ? t('update.sending') : t('update.ready', { version })}
      </span>
      <button
        type="button"
        className="button small"
        onClick={() => void window.icolor.installUpdate().then((ok) => setBlocked(!ok))}
      >
        {t('update.restart')}
      </button>
      <button
        type="button"
        className="icon-button"
        aria-label={t('update.later')}
        title={t('update.later')}
        onClick={() => setVersion(null)}
      >
        <Icon name="close" />
      </button>
    </div>
  )
}
