import { fixed, LANGUAGES, t, type MessageKey } from '../../core/i18n'
import type { Material } from '../../core/materials'
import type { PageSpec, UnplaceableReason } from '../../core/layout/pack'
import type { BuiltSticker, StickerWarning } from '../../core/sticker'
import { LOW_RES_DPI } from '../../core/sticker'
import { mmToIn } from '../../core/units'

export const IS_WINDOWS = navigator.userAgent.includes('Windows')

/** The Undo shortcut as this computer's keyboards show it. */
export const UNDO_KEYS = IS_WINDOWS ? 'Ctrl+Z' : '⌘Z'

/** The file name at the end of a macOS or Windows path. */
export const fileName = (path: string): string => path.split(/[\\/]/).pop() ?? path

export const WARNING_TEXT: Record<StickerWarning, (s: BuiltSticker) => string> = {
  'low-res': (s) => t('warning.lowRes', { dpi: Math.round(s.sourceDpi), min: LOW_RES_DPI }),
  'no-background-found': () => t('warning.noBackground'),
  'border-removed': () => t('warning.borderRemoved')
}

/** A number of inches for display; without `digits`, as many decimals as it has. */
export const inchText = (v: number, digits = String(v).split('.')[1]?.length ?? 0): string =>
  t('value.in', { n: fixed(v, digits) })

/** A length in mm shown in inches, e.g. "3.33 in". */
export const inches = (mm: number): string => inchText(Number(mmToIn(mm).toFixed(2)))

/** Why a sticker can't be placed, naming the limit actually in use. */
export function unplaceableText(
  reason: UnplaceableReason,
  page: PageSpec,
  lengthMm: number
): string {
  if (reason === 'too-big-for-cell') return t('fit.cell')
  return reason === 'too-wide'
    ? t('fit.tooWide', { limit: inches(page.printableWidthMm) })
    : t('fit.tooLong', { limit: inches(lengthMm) })
}

/** An error from window.icolor, without Electron's "Error invoking remote method" wrapper. */
export function ipcErrorText(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e)
  return msg.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
}

export const mm = (v: number, digits = 1): string => t('value.mm', { n: fixed(v, digits) })

/** A material's name as shown: built-in ones are translated, the user's own are as typed. */
export function materialName(m: Material): string {
  const stock = `material.stock.${m.id.replace(/-(dye|pigment)$/, '')}`
  if (!m.builtIn || !(stock in LANGUAGES.en.messages)) return m.name
  return `${t(stock as MessageKey)} (${t(`material.ink.${m.ink}`)})`
}

/** Why a sticker's size changed by itself: it was too big for the label. */
export const shrunkToFitText = (name: string, artHeightMm: number): string =>
  t('fit.shrunk', { name, height: mm(artHeightMm) })
