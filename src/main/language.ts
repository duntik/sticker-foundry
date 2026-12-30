import {
  isLanguage,
  pickLanguage,
  setLanguage,
  type Language,
  type LanguageChoice
} from '../core/i18n'
import { readSettings, writeSettings } from './settings'

/** The user's language choice, kept in the settings in `dir` (userData). */
export class LanguageSetting {
  private readonly listeners: (() => void)[] = []
  choice: LanguageChoice
  /** What "System language" stands for on this computer. */
  readonly system: Language

  constructor(
    private readonly dir: string,
    preferred: readonly string[]
  ) {
    this.system = pickLanguage(preferred)
    const saved = readSettings(dir).language
    this.choice = isLanguage(saved) ? saved : 'system'
    setLanguage(this.current)
  }

  get current(): Language {
    return this.choice === 'system' ? this.system : this.choice
  }

  /** Switches language and remembers it; anything but a known choice means the system language. */
  choose(choice: unknown): void {
    this.choice = isLanguage(choice) ? choice : 'system'
    setLanguage(this.current)
    for (const cb of this.listeners) cb()
    writeSettings(this.dir, { language: this.choice })
  }

  /** Calls `cb` after every change. */
  onChange(cb: () => void): void {
    this.listeners.push(cb)
  }
}
