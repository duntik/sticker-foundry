import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  isLanguage,
  pickLanguage,
  setLanguage,
  type Language,
  type LanguageChoice
} from '../core/i18n'

/** The user's language choice, stored as settings.json in `dir` (userData). */
export class LanguageSetting {
  private readonly file: string
  private readonly listeners: (() => void)[] = []
  choice: LanguageChoice
  /** What "System language" stands for on this computer. */
  readonly system: Language

  constructor(dir: string, preferred: readonly string[]) {
    this.file = join(dir, 'settings.json')
    this.system = pickLanguage(preferred)
    const saved = this.read().language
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
    writeFileSync(this.file, JSON.stringify({ ...this.read(), language: this.choice }, null, 2))
  }

  /** Calls `cb` after every change. */
  onChange(cb: () => void): void {
    this.listeners.push(cb)
  }

  private read(): Record<string, unknown> {
    try {
      const raw: unknown = JSON.parse(readFileSync(this.file, 'utf8'))
      return typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {}
    } catch {
      return {}
    }
  }
}
