import { LANGUAGE_CODES, LANGUAGES, t, type LanguageChoice } from '../../../core/i18n'
import { useLanguage } from '../language'
import { Icon } from './Icon'

/** The language setting on the start screen; also in the menu under View. */
export function LanguagePicker(): React.JSX.Element {
  const choice = useLanguage((s) => s.choice)
  const language = useLanguage((s) => s.language)
  return (
    <label className="language-picker" title={t('language.menu')}>
      <Icon name="globe" />
      <select
        aria-label={t('language.menu')}
        value={choice}
        onChange={(e) => void window.icolor.setLanguage(e.target.value as LanguageChoice)}
      >
        <option value="system">
          {choice === 'system'
            ? t('language.system', { language: LANGUAGES[language].name })
            : t('language.systemPlain')}
        </option>
        {LANGUAGE_CODES.map((code) => (
          <option key={code} value={code}>
            {LANGUAGES[code].name}
          </option>
        ))}
      </select>
    </label>
  )
}
