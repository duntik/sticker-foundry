import { create } from 'zustand'
import type { SendRequest } from '../../shared/api'

/** The dialogs AI agents bring up. */
export const useAgentUi = create<{
  /** The AI agents dialog is open. */
  settings: boolean
  /** A job waiting for the user's yes or no. */
  print: { job: SendRequest; answer: (allowed: boolean) => void } | null
}>(() => ({ settings: false, print: null }))
