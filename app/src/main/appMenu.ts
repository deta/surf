import { app, Menu, shell } from 'electron'
import { isMac, isWindows, isLinux } from '@deta/utils/system'
import { ipcSenders } from './ipcHandlers'
import { toggleAdblocker } from './adblocker'
import { join } from 'path'
import { createSettingsWindow } from './settingsWindow'
import { updateUserConfig, getUserConfig } from './config'
import { execFile } from 'child_process'
import { promisify } from 'util'
import { importFiles } from './importer'
import { useLogScope } from '@deta/utils'
import { getActiveViewWebContents, getMainWindow } from './mainWindow'
import {
  NITOREL_PROFILE,
  getNitorelAccount,
  notifyResult,
  selectionNote,
  sendToDump
} from './nitorelBridge'
import { getAccount, signIn, signOut } from './nitorelAccount'
import { clipToMarks, notifyClip } from './nitorelClipper'
import { Notification } from 'electron'

const log = useLogScope('Main App Menu')
const execFileAsync = promisify(execFile)

let appMenu: AppMenu | null = null

interface MenuConfig {
  id?: string
  label?: string
  role?: string
  type?: 'separator' | 'submenu' | 'checkbox' | 'radio' | undefined
  accelerator?: string
  click?: () => void
  submenu?: MenuConfig[]
  checked?: boolean
}

class AppMenu {
  private menu: Electron.Menu | null = null
  private template: MenuConfig[] = []

  constructor() {
    this.initializeTemplate()
  }

  private initializeTemplate(): void {
    this.template = [
      this.getSurfMenu(),
      this.getFileMenu(),
      this.getEditMenu(),
      this.getViewMenu(),
      this.getNavigateMenu(),
      this.getWindowMenu(),
      this.getToolsMenu(),
      this.getNitorelMenu()
      // this.getHelpMenu()
    ]
  }

  public buildMenu(): void {
    // Set initial checkbox states based on user config
    this.updateCheckboxStates()
    this.menu = Menu.buildFromTemplate(this.template as any)
    Menu.setApplicationMenu(this.menu)
  }

  private updateCheckboxStates(): void {
    const userConfig = getUserConfig()
    const isVertical = userConfig.settings.tabs_orientation === 'vertical'

    // Update the checkbox state for "Show Tabs in Sidebar"
    for (const menuItem of this.template) {
      if (menuItem.submenu) {
        const tabsMenuItem = menuItem.submenu.find((item) => item.id === 'showTabsInSidebar')
        if (tabsMenuItem) {
          tabsMenuItem.checked = isVertical
          break
        }
      }
    }
  }

  public updateMenuItem(id: string, newLabel: string): void {
    for (const menuItem of this.template) {
      if (menuItem.submenu) {
        const item = menuItem.submenu.find((item) => item.id === id)
        if (item) {
          item.label = newLabel
          break
        }
      }
    }
    this.buildMenu()
  }

  public updateTabOrientationMenuItem(): void {
    const userConfig = getUserConfig()
    const isVertical = userConfig.settings.tabs_orientation === 'vertical'

    // Update the checkbox state for "Show Tabs in Sidebar"
    for (const menuItem of this.template) {
      if (menuItem.submenu) {
        const tabsMenuItem = menuItem.submenu.find((item) => item.id === 'showTabsInSidebar')
        if (tabsMenuItem) {
          tabsMenuItem.checked = isVertical
          break
        }
      }
    }
    this.buildMenu()
  }

  public getMenu(): Electron.Menu | null {
    return this.menu
  }

  private createDataLocationMenuItem(): MenuConfig {
    const userDataPath = app.getPath('userData')
    const surfDataPath = join(userDataPath, 'sffs_backend')
    const label = isMac()
      ? 'Nitorel Surf Verilerini Finder’da Göster'
      : 'Nitorel Surf Verilerini Dosya Yöneticisinde Göster'

    return {
      label,
      click: () => shell.openPath(surfDataPath)
    }
  }

  private getSurfMenu(isMacApp = isMac()): MenuConfig {
    const surfItems = [
      ...(isMacApp
        ? ([
            { label: 'Nitorel Surf Hakkında', role: 'about' },
            { type: 'separator' }
          ] as MenuConfig[])
        : []),
      {
        label: 'Ayarlar',
        accelerator: 'CmdOrCtrl+,',
        click: () => createSettingsWindow()
      },
      { type: 'separator' },
      this.createDataLocationMenuItem(),
      // {
      //   label: 'Invite Friends',
      //   click: () => ipcSenders.openInvitePage()
      // },
      ...(isMacApp
        ? [
            { type: 'separator' },
            { role: 'services', label: 'Servisler' },
            { type: 'separator' },
            {
              label: 'Nitorel Surf’ü Gizle',
              accelerator: 'CmdOrCtrl+H',
              role: 'hide'
            },
            {
              label: 'Diğerlerini Gizle',
              accelerator: 'CmdOrCtrl+Shift+H',
              role: 'hideOthers'
            },
            { label: 'Tümünü Göster', role: 'unhide' }
          ]
        : []),
      { type: 'separator' },
      { label: 'Nitorel Surf’ten Çık', role: 'quit' }
    ]

    return {
      label: isMacApp ? app.name : 'Nitorel Surf',
      submenu: surfItems as MenuConfig[]
    }
  }

  private getFileMenu(): MenuConfig {
    return {
      label: 'Dosya',
      submenu: [
        ...(isMac()
          ? ([
              { label: 'Pencereyi Kapat', role: 'close', accelerator: 'CmdOrCtrl+Shift+W' }
            ] as MenuConfig[])
          : []),
        {
          label: 'Yeni Sekme',
          accelerator: 'CmdOrCtrl+T',
          click: () => ipcSenders.createNewTab()
        },
        {
          label: 'Sekmeyi Kapat',
          accelerator: 'CmdOrCtrl+W',
          click: () => ipcSenders.closeActiveTab()
        },
        { type: 'separator' },
        // {
        //   label: 'Take Screenshot',
        //   accelerator: 'CmdOrCtrl+Shift+1',
        //   click: () => ipcSenders.startScreenshotPicker()
        // },
        {
          id: 'importFiles',
          label: 'Dosya İçe Aktar',
          click: () => importFiles()
        },
        // {
        //   id: 'openImporter',
        //   label: 'Import Bookmarks and History',
        //   click: () => {
        //     ipcSenders.openImporter()
        //   }
        // },
        ...(isMac() ? [] : [{ type: 'separator' }, { label: 'Çıkış', role: 'quit' }])
      ] as MenuConfig[]
    }
  }

  private getEditMenu(): MenuConfig {
    return {
      label: 'Düzen',
      submenu: [
        { label: 'Geri Al', role: 'undo' },
        { label: 'Yinele', role: 'redo' },
        { type: 'separator' },
        { label: 'Kes', role: 'cut' },
        { label: 'Kopyala', role: 'copy' },
        { label: 'Yapıştır', role: 'paste' },
        { label: 'Sil', role: 'delete' },
        { label: 'Tümünü Seç', role: 'selectAll' },
        { type: 'separator' },
        {
          label: 'Adresi Kopyala',
          accelerator: 'CmdOrCtrl+Shift+C',
          click: () => ipcSenders.copyActiveTabURL()
        },
        {
          label: 'Haftalık Ajanda',
          accelerator: 'CmdOrCtrl+Shift+A',
          click: () => ipcSenders.openAgenda()
        }
      ]
    }
  }

  private getViewMenu(): MenuConfig {
    return {
      label: 'Görünüm',
      submenu: [
        {
          id: 'showTabsInSidebar',
          label: 'Sekmeleri Kenar Çubuğunda Göster',
          type: 'checkbox',
          accelerator: 'CmdOrCtrl+O',
          click: () => ipcSenders.toggleTabsPosition()
        },
        { type: 'separator' },
        { label: 'Tam Ekran', role: 'togglefullscreen' },
        {
          label: 'Geliştirici Araçları',
          accelerator: isMac() ? 'Cmd+Option+I' : 'Ctrl+Shift+I',
          click: () => ipcSenders.openDevTools()
        }
      ]
    }
  }

  private getNavigateMenu(): MenuConfig {
    return {
      label: 'Gezinti',
      submenu: [
        // {
        //   label: 'My Stuff',
        //   accelerator: 'CmdOrCtrl+O',
        //   click: () => ipcSenders.openOasis()
        // },
        // {
        //   label: 'Browsing History',
        //   accelerator: 'CmdOrCtrl+Y',
        //   click: () => ipcSenders.openHistory()
        // },
        // { type: 'separator' },
        {
          label: 'Sekmeyi Yenile',
          accelerator: 'CmdOrCtrl+R',
          click: () => ipcSenders.reloadActiveTab()
        },
        {
          label: 'Sekmeyi Zorla Yenile',
          accelerator: 'CmdOrCtrl+Shift+R',
          click: () => ipcSenders.reloadActiveTab(true)
        }
      ]
    }
  }

  private getNitorelMenu(): MenuConfig {
    const openProfile = () => ipcSenders.openURL(NITOREL_PROFILE, true)
    return {
      label: 'Nitorel',
      submenu: [
        {
          label: "Sayfayı Marks'a ekle (.md)",
          accelerator: 'CmdOrCtrl+Shift+M',
          click: async () => {
            const contents = getActiveViewWebContents()
            if (!contents) return
            notifyClip(await clipToMarks(contents))
          }
        },
        {
          label: "Seçimi Dump'a gönder",
          accelerator: 'CmdOrCtrl+Shift+D',
          click: async () => {
            const contents = getActiveViewWebContents()
            if (!contents) return
            const selection: string = await contents
              .executeJavaScript('String(window.getSelection() ?? "")', true)
              .catch(() => '')
            if (!selection.trim()) {
              new Notification({
                title: 'Nitorel Dump',
                body: 'Önce metin seç.',
                silent: true
              }).show()
              return
            }
            notifyResult(
              'Dump',
              await sendToDump(selectionNote(selection, contents.getTitle(), contents.getURL())),
              openProfile
            )
          }
        },
        { type: 'separator' },
        {
          label: "Nitorel Profil'i aç",
          accelerator: 'CmdOrCtrl+Shift+N',
          click: openProfile
        },
        {
          label: 'Nitorel ayarları (Marks, .md)',
          click: () => createSettingsWindow('nitorel')
        },
        {
          label: 'Nitorel ile giriş yap (senkron)',
          click: async () => {
            try {
              const account = await signIn(getMainWindow() ?? undefined)
              new Notification({
                title: 'Nitorel',
                body: account.signedIn ? `Giriş yapıldı: ${account.email}` : 'Giriş yapılamadı.',
                silent: true
              }).show()
            } catch (err) {
              if (String(err).includes('cancelled')) return
              new Notification({
                title: 'Nitorel',
                body: `Giriş yapılamadı: ${err}`,
                silent: true
              }).show()
            }
          }
        },
        {
          label: 'Nitorel hesabından çıkış yap',
          click: async () => {
            const account = await getAccount()
            if (!account.signedIn) return
            await signOut()
            new Notification({
              title: 'Nitorel',
              body: 'Surf hesaptan çıkış yaptı.',
              silent: true
            }).show()
          }
        },
        {
          label: 'Oturumu kontrol et',
          click: async () => {
            const account = await getNitorelAccount().catch(() => null)
            new Notification({
              title: 'Nitorel',
              body: account
                ? `Bağlı: ${account.email || account.id}`
                : "Oturum yok: Profil'den giriş yap.",
              silent: true
            }).show()
            if (!account) openProfile()
          }
        }
      ]
    }
  }

  private getToolsMenu(): MenuConfig {
    return {
      label: 'Araçlar',
      submenu: [
        {
          id: 'adblocker',
          // this will automatically change to the correct label on startup
          // based on the previous stored state when the adblocker is initialized
          label: 'Reklam Engelleyiciyi Aç',
          click: () => toggleAdblocker('persist:horizon')
        },
        { type: 'separator' },
        {
          label: 'Uygulamayı Yenile',
          role: 'reload',
          accelerator: 'CmdOrCtrl+Alt+R'
        },
        {
          label: 'Uygulamayı Zorla Yenile',
          role: 'forceReload',
          accelerator: 'CmdOrCtrl+Alt+Shift+R'
        },
        {
          label: 'Nitorel Surf Geliştirici Araçları',
          accelerator: isMac() ? 'Cmd+Shift+I' : 'Option+Shift+I',
          role: 'toggleDevTools'
        }
      ]
    }
  }

  private getWindowMenu(): MenuConfig {
    return {
      label: 'Pencere',
      submenu: [
        { label: 'Simge Durumuna Küçült', role: 'minimize' },
        { label: 'Yakınlaştır', role: 'zoom' },
        ...(isMac()
          ? ([
              { type: 'separator' },
              { label: 'Tümünü Öne Getir', role: 'front' },
              { type: 'separator' },
              { label: 'Pencere', role: 'window' }
            ] as MenuConfig[])
          : [{ label: 'Kapat', role: 'close' }])
      ]
    }
  }

  private getHelpMenu(): MenuConfig {
    return {
      label: 'Yardım',
      submenu: [
        {
          label: 'Kısayol Listesini Aç',
          click: () => ipcSenders.openCheatSheet(),
          accelerator: 'F1'
        },
        {
          label: 'Değişiklik Günlüğünü Aç',
          click: () => ipcSenders.openChangelog()
        },
        /* TODO: renable when welcome page is ready and no bug
        {
          label: 'Open Welcome Page',
          click: () => ipcSenders.openWelcomePage()
        },
        */
        { type: 'separator' },
        {
          label: 'Geri Bildirim Gönder',
          click: () => ipcSenders.openFeedbackPage(),
          accelerator: 'CmdOrCtrl+Shift+H'
        },
        {
          label: 'Klavye Kısayolları',
          click: () => ipcSenders.openShortcutsPage()
        }
      ]
    }
  }
}

export const getAppMenu = (): Electron.Menu | null => {
  if (!appMenu) return null
  return appMenu.getMenu()
}

export const setAppMenu = (): void => {
  appMenu = new AppMenu()
  appMenu.buildMenu()
}

export const changeMenuItemLabel = (id: string, newLabel: string): void => {
  appMenu?.updateMenuItem(id, newLabel)
}

export const updateTabOrientationMenuItem = (): void => {
  appMenu?.updateTabOrientationMenuItem()
}

const checkForChangeWithTimeout = async (
  checkFn: () => Promise<boolean>,
  interval: number,
  timeout: number
): Promise<boolean> => {
  return new Promise(async (resolve) => {
    let elapsed = 0
    const initialResult = await checkFn()

    const intervalId = setInterval(async () => {
      elapsed += interval
      const currentResult = await checkFn()

      if (currentResult !== initialResult || elapsed >= timeout) {
        clearInterval(intervalId)
        resolve(currentResult !== initialResult)
      }
    }, interval)
  })
}
