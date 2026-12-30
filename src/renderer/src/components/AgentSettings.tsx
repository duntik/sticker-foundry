import { useEffect, useState } from 'react'
import { t } from '../../../core/i18n'
import type { AgentAccess } from '../../../shared/agentProtocol'
import { useAgentUi } from '../agentUi'
import { ipcErrorText } from '../copy'
import { Modal } from './Modal'

/** Text to paste somewhere else, with a button that copies it. */
function CopyBlock({
  title,
  hint,
  text
}: {
  title: string
  hint: string
  text: string
}): React.JSX.Element {
  const [copied, setCopied] = useState(false)
  return (
    <section className="agent-connect">
      <div className="agent-connect-head">
        <h3>{title}</h3>
        <button
          type="button"
          className="button small"
          aria-label={`${t('agents.copy')}: ${title}`}
          onClick={() => void navigator.clipboard.writeText(text).then(() => setCopied(true))}
        >
          {copied ? t('agents.copied') : t('agents.copy')}
        </button>
      </div>
      <p>{hint}</p>
      <pre tabIndex={0}>{text}</pre>
    </section>
  )
}

function AgentSettingsDialog(): React.JSX.Element {
  const [access, setAccess] = useState<AgentAccess | null>(null)
  const [error, setError] = useState<string | null>(null)
  const close = (): void => useAgentUi.setState({ settings: false })
  const failed = (e: unknown): void => setError(t('agents.failed', { reason: ipcErrorText(e) }))
  useEffect(() => {
    window.icolor.agentAccess().then(setAccess, failed)
    return window.icolor.onAgentAccess(setAccess)
  }, [])
  const allow = (on: boolean): void => {
    setError(null)
    window.icolor.setAgentAccess(on).then(setAccess, failed)
  }
  return (
    <Modal titleId="agents-title" onClose={close} wide>
      <h2 id="agents-title">{t('agents.title')}</h2>
      <p>{t('agents.intro')}</p>
      <p>{t('agents.safety')}</p>
      <label className="agent-switch">
        <input
          type="checkbox"
          checked={access?.enabled ?? false}
          disabled={!access}
          onChange={(e) => allow(e.target.checked)}
        />
        <span>{t('agents.allow')}</span>
        {access?.enabled && (
          <span className="agent-count">{t('agents.connected', { n: access.connected })}</span>
        )}
      </label>
      {error && (
        <p className="status error" role="alert">
          {error}
        </p>
      )}
      {access?.enabled && (
        <>
          <CopyBlock title="Claude Code" hint={t('agents.claudeHint')} text={access.command} />
          <CopyBlock title={t('agents.other')} hint={t('agents.otherHint')} text={access.json} />
        </>
      )}
      <div className="modal-actions">
        <button type="button" className="button primary" onClick={close}>
          {t('agents.done')}
        </button>
      </div>
    </Modal>
  )
}

/** Help → AI Agents: turns access on or off, and shows how to connect an agent. */
export function AgentSettings(): React.JSX.Element | null {
  return useAgentUi((s) => s.settings) ? <AgentSettingsDialog /> : null
}
