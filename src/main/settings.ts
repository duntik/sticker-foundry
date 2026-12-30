import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const SETTINGS_FILE = 'settings.json'

/** The app's own settings, in settings.json in `dir` (userData). Empty when missing or damaged. */
export function readSettings(dir: string): Record<string, unknown> {
  try {
    const raw: unknown = JSON.parse(readFileSync(join(dir, SETTINGS_FILE), 'utf8'))
    return typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

/** Stores `changes`, keeping every other setting. */
export function writeSettings(dir: string, changes: Record<string, unknown>): void {
  writeFileSync(
    join(dir, SETTINGS_FILE),
    JSON.stringify({ ...readSettings(dir), ...changes }, null, 2)
  )
}
