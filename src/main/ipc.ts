import { readFile, writeFile } from 'node:fs/promises'
import { basename } from 'node:path'
import { BrowserWindow, dialog, ipcMain } from 'electron'
import { t } from '../core/i18n'
import type { BuiltSticker } from '../core/sticker'
import { IPC, type DroppedFile, type SendRequest } from '../shared/api'
import { IMAGE_EXTENSIONS } from '../shared/images'
import { readableImages } from './heic'
import { sendLabels } from './jobs'
import { findQueues, queueState, submitPdf, submitRaw } from './printing'
import { fetchImage } from './webImage'
import type { Material } from '../core/materials'
import type { LanguageSetting } from './language'
import type { MaterialLibrary } from './materials'
import type { RecentProjects } from './recent'
import type { Updater } from './updater'

/** Sends in progress; an update never restarts the app during one. */
let sending = 0
export const isPrinting = (): boolean => sending > 0

const projectFilter = (): Electron.FileFilter[] => [
  { name: t('file.project'), extensions: ['icstudio'] }
]

/** Thin IPC wrappers over the print queue, job sending, dialogs, recent projects and updates. */
export function registerIpc(
  recent: RecentProjects,
  materials: MaterialLibrary,
  updater: Updater,
  languages: LanguageSetting
): void {
  ipcMain.on(IPC.language, (e) => {
    e.returnValue = { choice: languages.choice, language: languages.current }
  })
  ipcMain.handle(IPC.setLanguage, (_e, choice: unknown) => languages.choose(choice))
  ipcMain.handle(IPC.installUpdate, () => updater.install())
  ipcMain.handle(IPC.materials, () => materials.list())
  ipcMain.handle(IPC.saveMaterial, (_e, m: Material) => materials.save(m))
  ipcMain.handle(IPC.readableImages, (_e, files: DroppedFile[]) => readableImages(files))
  ipcMain.handle(IPC.fetchImage, (_e, url: string) => fetchImage(url))
  ipcMain.handle(IPC.queues, () => findQueues())
  ipcMain.handle(IPC.queueState, (_e, name: string) => queueState(name))
  ipcMain.handle(IPC.send, async (_e, req: SendRequest) => {
    const stickers = new Map<string, BuiltSticker>(req.stickers.map((s) => [s.id, s.built]))
    sending++
    try {
      return await sendLabels(
        req.queue,
        req.labels,
        stickers,
        req.material,
        req.project,
        {
          submitPdf: (q, pdf, title, opts) => submitPdf(q, pdf, title, opts),
          submitRaw: (q, bytes, title) => submitRaw(q, bytes, title),
          log: (msg) => console.log(`[send] ${msg}`)
        },
        req.background
      )
    } finally {
      sending--
    }
  })
  ipcMain.handle(IPC.openProject, async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender)
    const r = await (win
      ? dialog.showOpenDialog(win, { filters: projectFilter(), properties: ['openFile'] })
      : dialog.showOpenDialog({ filters: projectFilter(), properties: ['openFile'] }))
    if (r.canceled || r.filePaths.length === 0) return null
    const path = r.filePaths[0]
    const bytes = new Uint8Array(await readFile(path))
    recent.add(path)
    return { bytes, path }
  })
  ipcMain.handle(IPC.saveProject, async (e, bytes: Uint8Array, path?: string) => {
    let target = path
    if (!target) {
      const win = BrowserWindow.fromWebContents(e.sender)
      const opts = { filters: projectFilter(), defaultPath: `${t('file.defaultName')}.icstudio` }
      const r = await (win ? dialog.showSaveDialog(win, opts) : dialog.showSaveDialog(opts))
      if (r.canceled || !r.filePath) return null
      target = r.filePath
    }
    await writeFile(target, bytes)
    recent.add(target)
    return target
  })
  ipcMain.handle(IPC.pickImages, async (e): Promise<DroppedFile[]> => {
    const win = BrowserWindow.fromWebContents(e.sender)
    const opts = {
      filters: [{ name: t('file.images'), extensions: IMAGE_EXTENSIONS }],
      properties: ['openFile' as const, 'multiSelections' as const]
    }
    const r = await (win ? dialog.showOpenDialog(win, opts) : dialog.showOpenDialog(opts))
    if (r.canceled) return []
    return Promise.all(
      r.filePaths.map(async (p) => ({
        name: basename(p),
        bytes: new Uint8Array(await readFile(p))
      }))
    )
  })
  ipcMain.handle(IPC.recent, () => recent.list())
  ipcMain.handle(IPC.openRecent, async (_e, path: string) => {
    const bytes = new Uint8Array(await readFile(path))
    recent.add(path)
    return bytes
  })
}
