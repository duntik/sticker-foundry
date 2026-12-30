import de from './de.json'
import en from './en.json'
import ru from './ru.json'

/**
 * The app's languages, each under its own name. To add one, see docs/TRANSLATING.md. The files
 * are flat i18next-style JSON ({{name}} placeholders, _one/_few/_many/_other plurals), so
 * translation tools read them.
 */
export const LANGUAGES = {
  en: { name: 'English', messages: en },
  de: { name: 'Deutsch', messages: de },
  ru: { name: 'Русский', messages: ru }
} satisfies Record<string, { name: string; messages: Record<string, string> }>

export type Language = keyof typeof LANGUAGES
/** What the user picked: a language, or whatever the computer uses. */
export type LanguageChoice = Language | 'system'

type WithoutPlural<K> = K extends `${infer Base}_${'one' | 'other'}` ? Base : K
export type MessageKey = WithoutPlural<keyof typeof en>

export const LANGUAGE_CODES = Object.keys(LANGUAGES) as Language[]
export const isLanguage = (v: unknown): v is Language => LANGUAGE_CODES.includes(v as Language)

/** The first of the computer's preferred languages ("de-AT", "ru") that the app has, else English. */
export function pickLanguage(preferred: readonly string[]): Language {
  for (const tag of preferred) {
    const code = tag.toLowerCase().split(/[-_]/)[0]
    if (isLanguage(code)) return code
  }
  return 'en'
}

// One per process: the main process, the window and each sticker worker set their own.
let current: Language = 'en'
let plurals = new Intl.PluralRules(current)
let decimal = '.'

export const language = (): Language => current

export function setLanguage(code: Language): void {
  current = code
  plurals = new Intl.PluralRules(code)
  decimal = (1.1).toLocaleString(code).charAt(1)
}

/** The text for `key` in the current language. `count` picks the plural form. */
export function t(key: MessageKey, params: Record<string, string | number> = {}): string {
  const messages: Record<string, string> = LANGUAGES[current].messages
  const text =
    typeof params.count === 'number'
      ? (messages[`${key}_${plurals.select(params.count)}`] ?? messages[`${key}_other`])
      : messages[key]
  return (text ?? (en as Record<string, string>)[key] ?? key).replace(
    /\{\{(\w+)\}\}/g,
    (whole, name: string) => String(params[name] ?? whole)
  )
}

/** `v` with a fixed number of decimals and the language's decimal separator. */
export const fixed = (v: number, digits: number): string => v.toFixed(digits).replace('.', decimal)
