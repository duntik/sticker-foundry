import { t } from '../../../core/i18n'
import { useEffect, useState } from 'react'
import { useAgentUi } from '../agentUi'
import { fileName } from '../copy'
import { useStore } from '../store'
import { Icon } from './Icon'
import { LanguagePicker } from './LanguagePicker'

/** Shown on the mat while the project is empty: a die-cut drop target, and recent projects. */
export function StartScreen(): React.JSX.Element {
  const [recent, setRecent] = useState<string[]>([])
  const openRecent = useStore((s) => s.openRecent)
  useEffect(
    () =>
      void window.icolor
        .recent()
        .then(setRecent)
        .catch(() => setRecent([])),
    []
  )
  return (
    <div className="start">
      <div className="start-target">
        <svg
          className="start-cut"
          viewBox="0 0 400 220"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <rect x="3" y="3" width="394" height="214" rx="34" pathLength="100" />
        </svg>
        <p className="start-lead">{t('start.lead')}</p>
        <p className="start-sub">{t('start.sub')}</p>
      </div>
      {recent.length > 0 && (
        <section className="recent-block" aria-labelledby="recent-title">
          <h2 id="recent-title">{t('start.recent')}</h2>
          <ul className="recent">
            {recent.map((p) => (
              <li key={p}>
                <button
                  type="button"
                  className="recent-item"
                  title={p}
                  onClick={() => openRecent(p)}
                >
                  <Icon name="file" />
                  <span className="recent-name">{fileName(p)}</span>
                  <span className="recent-path">{p.split(/[\\/]/).slice(-3, -1).join('/')}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="start-foot">
        <LanguagePicker />
        <button
          type="button"
          className="start-link"
          onClick={() => useAgentUi.setState({ settings: true })}
        >
          <Icon name="agent" />
          {t('agents.title')}
        </button>
      </div>
    </div>
  )
}
