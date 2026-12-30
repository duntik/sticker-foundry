import { t } from '../../../core/i18n'
import mark from '../../../../build/icon-src/icon.svg'
import { fileName } from '../copy'
import { useStore } from '../store'

/** The app mark, the open project, and the Free / Sheet switch. New, Open and Save are in the File menu. */
export function ProjectBar(): React.JSX.Element {
  const { project, update, path } = useStore()
  return (
    <div className="project-bar">
      <div className="brand">
        <img src={mark} alt="" width={28} height={28} />
        <div className="brand-text">
          <p className="brand-name">Sticker Foundry</p>
          <p className="project-name" title={path ?? undefined}>
            {path ? fileName(path) : t('project.untitled')}
          </p>
        </div>
      </div>
      <div className="segmented wide" role="group" aria-label={t('project.layoutMode')}>
        <button
          type="button"
          aria-pressed={project.layoutMode === 'free'}
          onClick={() => update({ layoutMode: 'free' })}
        >
          {t('project.free')}
        </button>
        <button
          type="button"
          aria-pressed={project.layoutMode === 'sheet'}
          onClick={() => update({ layoutMode: 'sheet' })}
        >
          {t('project.sheets')}
        </button>
      </div>
    </div>
  )
}
