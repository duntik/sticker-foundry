import { basename } from 'node:path'
import type { MenuItemConstructorOptions } from 'electron'
import { LANGUAGE_CODES, LANGUAGES, t, type Language, type LanguageChoice } from '../core/i18n'
import type { MenuCommand } from '../shared/api'

/** What the menu needs from the main process; kept apart so the template can be tested. */
export interface MenuActions {
  /** Hands a command to the window's renderer. */
  send(command: MenuCommand): void
  /** Pops the File menu up over the window (⌘F). */
  showFileMenu(): void
  /** Empties Open Recent (its Clear Menu item). */
  clearRecent(): void
  /** The language setting, and what "System language" stands for here. */
  language(): { choice: LanguageChoice; system: Language }
  chooseLanguage(choice: LanguageChoice): void
  /** Check for Updates… in the app menu. */
  checkForUpdates(): void
}

type PlainCommand = Exclude<MenuCommand['type'], 'openRecent'>
const sender = (actions: MenuActions) => (type: PlainCommand) => (): void => actions.send({ type })

/** The File menu's items, shared by the menu bar and the ⌘F pop-up. */
export function fileMenuItems(
  recent: string[],
  actions: MenuActions
): MenuItemConstructorOptions[] {
  const send = sender(actions)
  return [
    { label: t('menu.new'), accelerator: 'CmdOrCtrl+N', click: send('new') },
    { label: t('menu.open'), accelerator: 'CmdOrCtrl+O', click: send('open') },
    {
      label: t('menu.openRecent'),
      submenu: [
        ...recent.map((path): MenuItemConstructorOptions => ({
          label: basename(path),
          sublabel: path,
          click: () => actions.send({ type: 'openRecent', path })
        })),
        ...(recent.length
          ? [{ type: 'separator' } as const]
          : [{ label: t('menu.noRecent'), enabled: false }]),
        {
          label: t('menu.clearRecent'),
          enabled: recent.length > 0,
          click: () => actions.clearRecent()
        }
      ]
    },
    { type: 'separator' },
    { label: t('menu.addImages'), accelerator: 'CmdOrCtrl+I', click: send('addImages') },
    {
      label: t('menu.addContactSheet'),
      accelerator: 'Shift+CmdOrCtrl+I',
      click: send('addContactSheet')
    },
    { type: 'separator' },
    { label: t('menu.save'), accelerator: 'CmdOrCtrl+S', click: send('save') },
    { label: t('menu.saveAs'), accelerator: 'Shift+CmdOrCtrl+S', click: send('saveAs') },
    { type: 'separator' },
    // Focus only; see runMenuCommand.
    { label: t('menu.print'), accelerator: 'CmdOrCtrl+P', click: send('print') },
    { type: 'separator' },
    { role: 'close', label: t('menu.close') }
  ]
}

/** View → Language: the system's, then every language under its own name. */
function languageItems(actions: MenuActions): MenuItemConstructorOptions[] {
  const { choice, system } = actions.language()
  const item = (value: LanguageChoice, label: string): MenuItemConstructorOptions => ({
    label,
    type: 'radio',
    checked: choice === value,
    click: () => actions.chooseLanguage(value)
  })
  return [
    item('system', t('language.system', { language: LANGUAGES[system].name })),
    { type: 'separator' },
    ...LANGUAGE_CODES.map((code) => item(code, LANGUAGES[code].name))
  ]
}

/** The application menu: File, Edit, Stickers, View, Window and Help (and the app menu on a Mac). */
export function menuTemplate(
  recent: string[],
  actions: MenuActions,
  isMac = process.platform === 'darwin'
): MenuItemConstructorOptions[] {
  const send = sender(actions)
  return [
    ...(isMac
      ? [
          {
            role: 'appMenu' as const,
            submenu: [
              { role: 'about' as const, label: t('menu.about') },
              { label: t('menu.checkForUpdates'), click: () => actions.checkForUpdates() },
              { type: 'separator' as const },
              { role: 'services' as const, label: t('menu.services') },
              { type: 'separator' as const },
              { role: 'hide' as const, label: t('menu.hide') },
              { role: 'hideOthers' as const, label: t('menu.hideOthers') },
              { role: 'unhide' as const, label: t('menu.showAll') },
              { type: 'separator' as const },
              { role: 'quit' as const, label: t('menu.quit') }
            ]
          }
        ]
      : []),
    {
      label: t('menu.file'),
      submenu: [
        ...fileMenuItems(recent, actions),
        // Hidden; macOS still answers its shortcut.
        {
          label: t('menu.showFileMenu'),
          accelerator: 'CmdOrCtrl+F',
          visible: false,
          acceleratorWorksWhenHidden: true,
          click: () => actions.showFileMenu()
        }
      ]
    },
    {
      label: t('menu.edit'),
      submenu: [
        // The renderer undoes typing while a text field has focus, else the last project change.
        { label: t('menu.undo'), accelerator: 'CmdOrCtrl+Z', click: send('undo') },
        { label: t('menu.redo'), accelerator: 'Shift+CmdOrCtrl+Z', click: send('redo') },
        { type: 'separator' },
        { role: 'cut', label: t('menu.cut') },
        { role: 'copy', label: t('menu.copy') },
        { role: 'paste', label: t('menu.paste') },
        { role: 'selectAll', label: t('menu.selectAll') }
      ]
    },
    {
      label: t('menu.stickers'),
      submenu: [
        { label: t('menu.duplicate'), accelerator: 'CmdOrCtrl+D', click: send('duplicate') },
        // No accelerator: macOS would take Backspace from text fields. The renderer handles the key.
        { label: t('menu.remove'), click: send('remove') },
        { type: 'separator' },
        { label: t('menu.layoutFree'), accelerator: 'CmdOrCtrl+1', click: send('layoutFree') },
        { label: t('menu.layoutSheet'), accelerator: 'CmdOrCtrl+2', click: send('layoutSheet') }
      ]
    },
    {
      label: t('menu.view'),
      submenu: [
        { role: 'resetZoom', label: t('menu.resetZoom') },
        { role: 'zoomIn', label: t('menu.zoomIn') },
        { role: 'zoomOut', label: t('menu.zoomOut') },
        { type: 'separator' },
        { role: 'togglefullscreen', label: t('menu.fullScreen') },
        { type: 'separator' },
        { label: t('language.menu'), submenu: languageItems(actions) }
      ]
    },
    {
      role: 'windowMenu',
      label: t('menu.window'),
      submenu: [
        { role: 'minimize', label: t('menu.minimize') },
        { role: 'zoom', label: t('menu.zoom') },
        ...(isMac
          ? [{ type: 'separator' as const }, { role: 'front' as const, label: t('menu.front') }]
          : [{ role: 'close' as const, label: t('menu.close') }])
      ]
    },
    {
      role: 'help',
      label: t('menu.help'),
      submenu: [{ label: t('menu.agents'), click: send('agents') }]
    }
  ]
}
