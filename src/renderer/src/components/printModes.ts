import type { MessageKey } from '../../../core/i18n'
import type { Project } from '../../../core/project/schema'

/** Each job mode: its name in the Job menu, and the send button's label. */
export const MODES = {
  'print+cut': { option: 'print.printCut', action: 'print.doPrintCut' },
  print: { option: 'print.printOnly', action: 'print.doPrint' },
  cut: { option: 'print.cutOnly', action: 'print.doCut' }
} as const satisfies Record<Project['mode'], { option: MessageKey; action: MessageKey }>
