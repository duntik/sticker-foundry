import { create } from 'zustand'
import { setLanguage } from '../../core/i18n'
import type { LanguageState } from '../../shared/api'

/** The language setting, kept in step with the main process. Subscribing re-renders on a switch. */
export const useLanguage = create<LanguageState>(() => ({ choice: 'system', language: 'en' }))

function apply(state: LanguageState): void {
  setLanguage(state.language)
  document.documentElement.lang = state.language
  useLanguage.setState(state)
}

/** Call before the first render; follows changes for as long as the window lives. */
export function startLanguage(): void {
  window.icolor.onLanguage(apply)
  apply(window.icolor.language())
}
