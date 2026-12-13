import { app, BrowserWindow, session, shell } from 'electron'
import { appIcon } from './appIcon'
import { isAllowedSettingsLink } from './guestPopupPolicy'
import { join } from 'path'
import { is } from '@electron-toolkit/utils'
import { applyCSPToSession } from './csp'
import { isMac } from '@deta/utils/system'
import { SettingsWindowTab } from '@deta/types/src/window.types'
import { SettingsWindowEntrypoint } from './utils'
import { getUserConfig } from './config'

let settingsWindow: BrowserWindow | undefined

export function createSettingsWindow(tab?: SettingsWindowTab) {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    if (tab) loadSettingsPage(settingsWindow, tab)
    settingsWindow.show()
    return
  }

  const settingsWindowSession = session.fromPartition('persist:surf-app-session')

  settingsWindow = new BrowserWindow({
    // Resizable with a floor: a fixed-size window on Wayland/Hyprland can be given a
    // different size by the compositor, which left an unpainted grey strip on the
    // right and bottom. The page fills whatever size the window ends up with.
    width: 980,
    height: 760,
    minWidth: 760,
    minHeight: 520,
    useContentSize: true,
    backgroundColor: getUserConfig().settings?.app_style === 'dark' ? '#1c1915' : '#fbf6ec',
    fullscreenable: false,
    show: false,
    resizable: true,
    autoHideMenuBar: true,
    title: 'Ayarlar',
    frame: !isMac(),
    trafficLightPosition: { x: 24, y: 24 },
    titleBarStyle: isMac() ? 'hidden' : 'default',
    ...(process.platform === 'linux' ? { icon: appIcon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/core.js'),
      additionalArguments: [
        `--userDataPath=${app.getPath('userData')}`,
        `--settings-window-entry-point=${SettingsWindowEntrypoint}`
      ],
      defaultFontSize: 14,
      session: settingsWindowSession,
      webviewTag: false,
      sandbox: false,
      nodeIntegration: false,
      contextIsolation: true
    }
  })

  applyCSPToSession(settingsWindowSession)

  settingsWindow.on('ready-to-show', () => {
    if (!is.dev) {
      settingsWindow?.showInactive()
    } else {
      settingsWindow?.show()
    }
  })

  settingsWindow.webContents.on('will-navigate', (event) => {
    event.preventDefault()
  })

  settingsWindow.webContents.setWindowOpenHandler((details) => {
    const ALLOWED_DOMAINS = [
      'https://nitorel.com',
      'https://surf.nitorel.com',
      'https://github.com'
    ]

    const isAllowedUrl = isAllowedSettingsLink(details.url, ALLOWED_DOMAINS)
    if (isAllowedUrl) {
      shell.openExternal(details.url)
    }

    return { action: 'deny' }
  })

  loadSettingsPage(settingsWindow, tab)
}

function loadSettingsPage(win: BrowserWindow, tab?: SettingsWindowTab) {
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    const tabParam = tab ? `?tab=${tab}` : ''
    win.loadURL(`${process.env['ELECTRON_RENDERER_URL']}/Settings/settings.html${tabParam}`)
  } else {
    // loadFile takes the query separately; appended to the path it becomes part of the file name.
    win.loadFile(join(__dirname, '../renderer', 'Settings', 'settings.html'), {
      query: tab ? { tab } : {}
    })
  }
}

export function getSettingsWindow(): BrowserWindow | undefined {
  return settingsWindow
}
