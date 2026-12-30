import { t } from '../../../core/i18n'
import { isUncalibrated } from '../../../core/materials'
import { useAgentUi } from '../agentUi'
import { materialName } from '../copy'
import { Modal } from './Modal'
import { MODES } from './printModes'

/** An AI agent asked to print: the user sees the job and decides. Nothing is sent before that. */
export function AgentPrintRequest(): React.JSX.Element | null {
  const request = useAgentUi((s) => s.print)
  if (!request) return null
  const { job, answer } = request
  const { mode, copies } = job.project
  const { cut } = job.material
  const rows = [
    [t('print.job'), t(MODES[mode].option)],
    [t('agents.labels'), t('agents.labelCount', { labels: job.labels.length, copies })],
    [t('print.printer'), job.queue],
    [t('agents.material'), materialName(job.material)],
    ...(mode === 'print' ? [] : [[t('agents.knife'), t('agents.knifeValue', { ...cut })]])
  ]
  return (
    <Modal titleId="agent-print-title" onClose={() => answer(false)}>
      <h2 id="agent-print-title">{t('agents.printTitle')}</h2>
      <p>{t('agents.printBody')}</p>
      <dl className="agent-job">
        {rows.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {mode !== 'print' && isUncalibrated(job.material) && <p>{t('agents.uncalibrated')}</p>}
      <div className="modal-actions">
        <button type="button" className="button" onClick={() => answer(false)}>
          {t('agents.dontPrint')}
        </button>
        <button type="button" className="button primary" onClick={() => answer(true)}>
          {t(MODES[mode].action)}
        </button>
      </div>
    </Modal>
  )
}
