import * as cups from './cups'
import * as winspool from './winspool'

/** The print system of the computer the app runs on: the Windows spooler, or CUPS. */
const system = process.platform === 'win32' ? winspool : cups

export const findQueues = (): ReturnType<typeof cups.findQueues> => system.findQueues()
export const queueState = (name: string): ReturnType<typeof cups.queueState> =>
  system.queueState(name)
export const submitRaw = (name: string, bytes: Uint8Array, title: string): Promise<string> =>
  system.submitRaw(name, bytes, title)
export const submitPdf = (
  name: string,
  pdf: Uint8Array,
  title: string,
  opts: cups.PdfOptions
): Promise<string> => system.submitPdf(name, pdf, title, opts)
