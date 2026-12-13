import { isMac } from '@deta/utils/system'
import { app, BrowserWindow, dialog, session } from 'electron'
import path from 'path'
import { setAdblockerState, getAdblockerState } from './adblocker'
import { getActiveViewWebContents, getMainWindow, getWebContentsViews } from './mainWindow'
import { getUserConfig, updateUserConfig, updateUserConfigSettings } from './config'
import { handleDragStart } from './drag'
import {
  BrowserType,
  ElectronAppInfo,
  RightSidebarTab,
  SFFSResource,
  UserSettings
} from '@deta/types'
import { getPackageRelease, getPlatform, isDefaultBrowser } from './utils'
import { resolveContainedFile } from './pathPolicy'
import { updateTabOrientationMenuItem } from './appMenu'
import { createSettingsWindow, getSettingsWindow } from './settingsWindow'

import { IPC_EVENTS_MAIN, NewWindowRequest } from '@deta/services/ipc'
import { exportResource, openResourceAsFile } from './downloadManager'
import { getAppMenu } from './appMenu'

import fs from 'fs/promises'
import tokenManager from './token'
import { getAccount, signIn, signOut, syncRequest } from './nitorelAccount'
import {
  createMarksTask,
  getMarksAgenda,
  MARKS_TASK_TITLE_MAX,
  saveToMarks,
  sendToDay,
  sendToDump,
  setMarksTaskDone
} from './nitorelBridge'
import { isNitorelApp, openNitorelApp } from './nitorelApps'
import {
  clipToMarks,
  getClipperSettings,
  notifyClip,
  openClipFolder,
  updateClipperSettings
} from './nitorelClipper'
import { updateCachedSpaces } from './spaces'
import { useLogScope } from '@deta/utils'
import {
  isTopFrame,
  isResourceDocument,
  isCoreDocument,
  isExpectedDocument
} from './ipcSenderPolicy'
import { pathToFileURL } from 'node:url'

const log = useLogScope('IpcHandlers')

// let prompts: EditablePrompt[] = []

export function setupIpc(backendRootPath: string) {
  setupIpcHandlers(backendRootPath)
}

// Authorize the real top frame, not merely a matching WebContents id or URL prefix.
export const validateIPCSender = (event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent) => {
  try {
    const frame = event.senderFrame
    if (!frame || event.sender.isDestroyed() || !isTopFrame(frame, event.sender.mainFrame))
      return false
    const mainWindow = getMainWindow()
    const settingsWindow = getSettingsWindow()
    if (mainWindow && !mainWindow.isDestroyed() && event.sender.id === mainWindow.webContents.id) {
      return isCoreDocument(frame.url)
    }
    if (
      settingsWindow &&
      !settingsWindow.isDestroyed() &&
      event.sender.id === settingsWindow.webContents.id
    ) {
      const expected =
        import.meta.env.DEV && process.env.ELECTRON_RENDERER_URL
          ? `${process.env.ELECTRON_RENDERER_URL}/Settings/settings.html`
          : pathToFileURL(
              path.join(app.getAppPath(), 'out', 'renderer', 'Settings', 'settings.html')
            ).href
      return isExpectedDocument(frame.url, expected)
    }
    if (isResourceDocument(frame.url)) {
      return getWebContentsViews().some(
        (view) => !view.webContents.isDestroyed() && view.webContents.id === event.sender.id
      )
    }
    return false
  } catch {
    return false
  }
}

function setupIpcHandlers(backendRootPath: string) {
  IPC_EVENTS_MAIN.tokenCreate.handle(async (event, data) => {
    if (!validateIPCSender(event)) return null
    return tokenManager.create(data)
  })

  IPC_EVENTS_MAIN.webviewReadResourceData.handle(async (_, { token, resourceId }) => {
    if (!tokenManager.verify(token, resourceId)) return null
    tokenManager.revoke(token)

    let fileHandle: fs.FileHandle | null = null

    try {
      const base_path = path.join(app.getPath('userData'), 'sffs_backend', 'resources')
      const resource_path = await resolveContainedFile(base_path, path.join(base_path, resourceId))
      if (!resource_path) return null
      fileHandle = await fs.open(resource_path, 'r')

      const stats = await fileHandle.stat()
      if (!stats.isFile()) return null
      const buffer = Buffer.alloc(stats.size)
      await fileHandle.read(buffer, 0, stats.size, 0)

      return buffer
    } catch (error) {
      log.log('failed to read resource file', error)
      return null
    } finally {
      if (fileHandle) {
        await fileHandle.close().catch(() => {})
      }
    }
  })

  IPC_EVENTS_MAIN.showAppMenuPopup.on((event, _) => {
    if (!validateIPCSender(event)) return
    getAppMenu()?.popup()
  })

  IPC_EVENTS_MAIN.setAdblockerState.on(async (event, { partition, state }) => {
    if (!validateIPCSender(event)) return

    setAdblockerState(partition, state)
  })

  IPC_EVENTS_MAIN.getAdblockerState.handle(async (event, partition) => {
    if (!validateIPCSender(event)) return null

    return getAdblockerState(partition)
  })

  IPC_EVENTS_MAIN.captureWebContents.handle(async (event) => {
    if (!validateIPCSender(event)) return null

    const window = getMainWindow()
    if (!window) return null

    const PADDING = 40
    const rect = window.getContentBounds()
    const image = await window.webContents.capturePage({
      ...rect,
      x: 0,
      y: PADDING
    })
    return image.toDataURL()
  })

  IPC_EVENTS_MAIN.showOpenDialog.handle(async (event, options) => {
    if (!validateIPCSender(event)) return null

    const window = getMainWindow()
    if (!window) return null

    const result = await dialog.showOpenDialog(window, options)
    if (result.canceled) return null
    return result.filePaths
  })

  IPC_EVENTS_MAIN.restartApp.on((event) => {
    if (!validateIPCSender(event)) return

    app.relaunch()
    app.exit()
  })

  IPC_EVENTS_MAIN.updateTrafficLights.on((event, visible) => {
    if (!validateIPCSender(event)) return

    if (isMac()) {
      const window = getMainWindow()
      window?.setWindowButtonVisibility(visible)
    }
  })

  IPC_EVENTS_MAIN.controlWindow.on((event, action) => {
    if (!validateIPCSender(event)) return

    const window = getMainWindow()
    if (!window) return

    if (action === 'minimize') {
      window.minimize()
    } else if (action === 'toggle-maximize') {
      window.isMaximized() ? window.unmaximize() : window.maximize()
    } else if (action === 'close') {
      window.close()
    } else {
      log.error('Invalid action', action)
    }
  })

  IPC_EVENTS_MAIN.openSettings.on((event, tab) => {
    if (!validateIPCSender(event)) return

    createSettingsWindow(tab)
  })

  IPC_EVENTS_MAIN.screenshotPage.handle(async (event, rect) => {
    if (!validateIPCSender(event)) return null

    const window = getMainWindow()
    if (!window) return null

    const image = await window.webContents.capturePage(rect)
    return image.toDataURL()
  })

  IPC_EVENTS_MAIN.getUserConfig.handle(async (event) => {
    if (!validateIPCSender(event)) return null

    return getUserConfig()
  })

  IPC_EVENTS_MAIN.startDrag.on(async (event, { resourceId, filePath, fileType }) => {
    if (!validateIPCSender(event)) return

    log.debug('Start drag', resourceId, filePath, fileType)
    const sender = event.sender
    await handleDragStart(sender, resourceId, filePath, fileType)
  })

  IPC_EVENTS_MAIN.updateUserConfigSettings.on(async (event, settings) => {
    if (!validateIPCSender(event)) return

    const updatedSettings = updateUserConfigSettings(settings)

    // Update menu items if tab orientation changed
    if (settings.tabs_orientation) {
      updateTabOrientationMenuItem()
    }

    // notify other windows of the change
    ipcSenders.userConfigSettingsChange(updatedSettings)
  })

  IPC_EVENTS_MAIN.updateUserConfig.on(async (event, config) => {
    if (!validateIPCSender(event)) return

    updateUserConfig(config)
  })

  IPC_EVENTS_MAIN.updateInitializedTabs.on(async (event, value) => {
    if (!validateIPCSender(event)) return

    updateUserConfig({ initialized_tabs: value })
  })

  IPC_EVENTS_MAIN.getAppInfo.handle(async (event) => {
    if (!validateIPCSender(event)) return null

    const version = process.env.APP_VERSION ?? app.getVersion()
    const pkgrel = getPackageRelease()
    return {
      version: pkgrel ? `${version}-${pkgrel}` : version,
      platform: getPlatform()
    } as ElectronAppInfo
  })

  IPC_EVENTS_MAIN.interceptRequestHeaders.handle((event, { urls, partition }) => {
    if (!validateIPCSender(event)) return null

    const filter = {
      urls: urls
    }

    const webRequest = session.fromPartition(partition).webRequest

    const cleanup = () => webRequest.onBeforeSendHeaders(null)

    return new Promise((resolve, reject) => {
      let timeout

      webRequest.onBeforeSendHeaders(filter, (details, callback) => {
        log.debug('Request intercepted:', details)

        callback({})
        cleanup()
        clearTimeout(timeout)
        resolve({ url: details.url, headers: details.requestHeaders })
      })

      timeout = setTimeout(() => {
        cleanup()
        reject(new Error('Request interception timed out'))
      }, 20000)
    })
  })

  IPC_EVENTS_MAIN.nitorelAccountGet.handle(async (event) => {
    if (!validateIPCSender(event)) return { signedIn: false }
    return getAccount()
  })

  IPC_EVENTS_MAIN.nitorelSignIn.handle(async (event) => {
    if (!validateIPCSender(event)) return { error: 'invalid_sender' }
    try {
      return await signIn(getMainWindow() ?? undefined)
    } catch (err) {
      log.warn('Nitorel sign-in failed', err)
      return { error: String((err as Error)?.message ?? err) }
    }
  })

  IPC_EVENTS_MAIN.nitorelSignOut.handle(async (event) => {
    if (!validateIPCSender(event)) return getAccount()
    return signOut()
  })

  // Only the main window runs the notes sync; the request is limited to the vault's Surf folder.
  IPC_EVENTS_MAIN.nitorelSync.handle(async (event, req) => {
    const mainWindow = getMainWindow()
    if (
      !validateIPCSender(event) ||
      !mainWindow ||
      mainWindow.isDestroyed() ||
      event.sender.id !== mainWindow.webContents.id
    ) {
      return { status: 403, etag: null, body: '' }
    }
    try {
      return await syncRequest(req)
    } catch (err) {
      log.warn('Nitorel sync request failed', err)
      return { status: 0, etag: null, body: String((err as Error)?.message ?? err) }
    }
  })

  // "Marks'a ekle" from the navigation bar: clips the active tab (see nitorelClipper.ts).
  IPC_EVENTS_MAIN.nitorelClip.handle(async (event) => {
    if (!validateIPCSender(event)) {
      return { ok: false, title: '', results: [] }
    }
    const contents = getActiveViewWebContents()
    if (!contents) {
      return {
        ok: false,
        title: '',
        results: [{ target: 'marks' as const, ok: false, text: 'Açık sekme yok' }]
      }
    }
    const outcome = await clipToMarks(contents)
    notifyClip(outcome)
    return outcome
  })

  IPC_EVENTS_MAIN.nitorelClipperSettingsGet.handle(async (event) => {
    if (!validateIPCSender(event)) throw new Error('invalid_sender')
    return getClipperSettings()
  })

  IPC_EVENTS_MAIN.nitorelClipperSettingsSet.handle(async (event, patch) => {
    if (!validateIPCSender(event)) throw new Error('invalid_sender')
    return updateClipperSettings(patch ?? {})
  })

  IPC_EVENTS_MAIN.nitorelClipPickFolder.handle(async (event) => {
    if (!validateIPCSender(event)) throw new Error('invalid_sender')
    const owner = BrowserWindow.fromWebContents(event.sender) ?? getMainWindow()
    const options: Electron.OpenDialogOptions = {
      title: 'Kırpıntıların kaydedileceği klasör',
      defaultPath: getClipperSettings().localFolder,
      properties: ['openDirectory', 'createDirectory']
    }
    const result = owner
      ? await dialog.showOpenDialog(owner, options)
      : await dialog.showOpenDialog(options)
    if (result.canceled || !result.filePaths[0]) return getClipperSettings()
    return updateClipperSettings({ localFolder: result.filePaths[0] })
  })

  IPC_EVENTS_MAIN.nitorelClipOpenFolder.handle(async (event) => {
    if (!validateIPCSender(event)) return
    await openClipFolder()
  })

  // New-tab capture box: send text to Dump / Marks / Day (the main process holds the session).
  IPC_EVENTS_MAIN.nitorelCapture.handle(async (event, { target, text }) => {
    if (!validateIPCSender(event)) return { ok: false, reason: 'failed', detail: 'invalid_sender' }
    if (typeof text !== 'string') return { ok: false, reason: 'failed', detail: 'empty' }
    if (target === 'dump') return sendToDump(text)
    if (target === 'day') return sendToDay(text)
    if (target === 'marks') {
      const match = text.match(/https?:\/\/\S+/i)
      if (!match) return { ok: false, reason: 'failed', detail: 'no_link' }
      const note = text.replace(match[0], ' ').replace(/\s+/g, ' ').trim()
      return saveToMarks(match[0], note)
    }
    return { ok: false, reason: 'failed', detail: 'bad_target' }
  })

  IPC_EVENTS_MAIN.nitorelOpenApp.on((event, app) => {
    if (!validateIPCSender(event) || !isNitorelApp(app)) return
    void openNitorelApp(app, (url) => ipcSenders.openInSidebar(url))
  })

  // Sidebar agenda: the week's Marks tasks.
  IPC_EVENTS_MAIN.nitorelMarksAgenda.handle(async (event) => {
    if (!validateIPCSender(event)) return { ok: false, reason: 'failed' }
    return getMarksAgenda()
  })

  IPC_EVENTS_MAIN.nitorelMarksTaskDone.handle(async (event, input) => {
    if (!validateIPCSender(event)) return 'failed'
    if (
      !input ||
      !Number.isSafeInteger(input.version) ||
      typeof input.project_id !== 'string' ||
      typeof input.id !== 'string' ||
      typeof input.done !== 'boolean'
    )
      return 'failed'
    return setMarksTaskDone(input)
  })

  IPC_EVENTS_MAIN.nitorelMarksTaskCreate.handle(async (event, input) => {
    if (!validateIPCSender(event)) return 'failed'
    const title = typeof input?.title === 'string' ? input.title.trim() : ''
    if (
      !input ||
      !Number.isSafeInteger(input.version) ||
      typeof input.project_id !== 'string' ||
      !input.project_id ||
      !title ||
      title.length > MARKS_TASK_TITLE_MAX ||
      !(
        input.due_date === null ||
        (typeof input.due_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.due_date))
      )
    )
      return 'failed'
    return createMarksTask({ ...input, title })
  })

  IPC_EVENTS_MAIN.isDefaultBrowser.handle((event) => {
    if (!validateIPCSender(event)) return null

    return isDefaultBrowser()
  })

  IPC_EVENTS_MAIN.setPrompts.on((event, prompts) => {
    if (!validateIPCSender(event)) return

    const window = getSettingsWindow()
    if (!window) {
      log.error('Settings window not found')
      return
    }

    IPC_EVENTS_MAIN.setPrompts.sendToWebContents(window.webContents, prompts)
  })

  IPC_EVENTS_MAIN.requestPrompts.on((event) => {
    if (!validateIPCSender(event)) return

    ipcSenders.getPrompts()
  })

  IPC_EVENTS_MAIN.resetPrompt.on((event, id) => {
    if (!validateIPCSender(event)) return

    ipcSenders.resetPrompt(id)
  })

  IPC_EVENTS_MAIN.openURL.on((event, { url, active, scopeId }) => {
    if (!validateIPCSender(event)) return
    ipcSenders.openURL(url, active, scopeId)
  })

  IPC_EVENTS_MAIN.openInvitePage.on((event) => {
    if (!validateIPCSender(event)) return
    ipcSenders.openInvitePage()
  })

  IPC_EVENTS_MAIN.updatePrompt.on((event, { id, content }) => {
    if (!validateIPCSender(event)) return

    ipcSenders.updatePrompt(id, content)
  })

  IPC_EVENTS_MAIN.openResourceLocally.on((event, resourceId: string) => {
    if (!validateIPCSender(event)) return

    try {
      const basePath = path.join(backendRootPath, 'resources')
      openResourceAsFile(resourceId, basePath)
    } catch (error) {
      log.error('Error opening resource file:', error)
    }
  })

  IPC_EVENTS_MAIN.exportResource.on((event, resourceId: string) => {
    if (!validateIPCSender(event)) return

    try {
      const basePath = path.join(backendRootPath, 'resources')
      exportResource(resourceId, basePath)
    } catch (error) {
      log.error('Error opening resource file:', error)
    }
  })

  IPC_EVENTS_MAIN.resetBackgroundImage.on((event) => {
    if (!validateIPCSender(event)) return

    ipcSenders.resetBackgroundImage()
  })

  IPC_EVENTS_MAIN.updateSpacesList.on((event, data) => {
    if (!validateIPCSender(event)) return

    updateCachedSpaces(data)
  })

  IPC_EVENTS_MAIN.updateViewBounds.on((event, { viewId, bounds }) => {
    if (!validateIPCSender(event)) return

    ipcSenders.updateViewBounds(viewId, bounds)
  })

  IPC_EVENTS_MAIN.focusMainRenderer.on((_) => {
    const window = getMainWindow()
    if (!window) {
      log.error('Main window not found')
      return []
    }
    window.webContents.focus()
    return true
  })
}

export const ipcSenders = {
  openCheatSheet: () => {
    const window = getMainWindow()
    if (!window) {
      log.error('Main window not found')
      return
    }

    IPC_EVENTS_MAIN.openCheatSheet.sendToWebContents(window.webContents)
  },

  openChangelog: () => {
    const window = getMainWindow()
    if (!window) {
      log.error('Main window not found')
      return
    }

    IPC_EVENTS_MAIN.openChangelog.sendToWebContents(window.webContents)
  },

  openInvitePage: () => {
    const window = getMainWindow()
    if (!window) {
      log.error('Main window not found')
      return
    }

    IPC_EVENTS_MAIN.openInvitePage.sendToWebContents(window.webContents)
  },

  openFeedbackPage: () => {
    const window = getMainWindow()
    if (!window) {
      log.error('Main window not found')
      return
    }

    IPC_EVENTS_MAIN.openFeedbackPage.sendToWebContents(window.webContents)
  },

  openWelcomePage: () => {
    const window = getMainWindow()
    if (!window) {
      log.error('Main window not found')
      return
    }

    IPC_EVENTS_MAIN.openWelcomePage.sendToWebContents(window.webContents)
  },

  openShortcutsPage: () => {
    const window = getMainWindow()
    if (!window) {
      log.error('Main window not found')
      return
    }

    IPC_EVENTS_MAIN.openShortcutsPage.sendToWebContents(window.webContents)
  },

  openImporter: () => {
    const window = getMainWindow()
    if (!window) {
      log.error('Main window not found')
      return
    }

    IPC_EVENTS_MAIN.openImporter.sendToWebContents(window.webContents)
  },

  browserFocusChanged: (state: 'focused' | 'unfocused') => {
    const window = getMainWindow()
    if (!window) {
      log.error('Main window not found')
      return
    }

    IPC_EVENTS_MAIN.browserFocusChange.sendToWebContents(window.webContents, { state })
  },

  adBlockChanged: (partition: string, state: boolean) => {
    const window = getMainWindow()
    if (!window) {
      log.error('Main window not found')
      return
    }

    IPC_EVENTS_MAIN.adBlockerStateChange.sendToWebContents(window.webContents, { partition, state })
  },

  getPrompts: () => {
    const window = getMainWindow()
    if (!window) {
      log.error('Main window not found')
      return
    }

    IPC_EVENTS_MAIN.requestPrompts.sendToWebContents(window.webContents)
  },

  resetPrompt: (id: string) => {
    const window = getMainWindow()
    if (!window) {
      log.error('Main window not found')
      return
    }

    IPC_EVENTS_MAIN.resetPrompt.sendToWebContents(window.webContents, id)
  },

  updatePrompt: (id: string, content: string) => {
    const window = getMainWindow()
    if (!window) {
      log.error('Main window not found')
      return
    }

    IPC_EVENTS_MAIN.updatePrompt.sendToWebContents(window.webContents, { id, content })
  },

  toggleSidebar: (visible?: boolean) => {
    const window = getMainWindow()
    if (!window) {
      log.error('Main window not found')
      return
    }

    IPC_EVENTS_MAIN.toggleSidebar.sendToWebContents(window.webContents, visible)
  },

  toggleTabsPosition: () => {
    const window = getMainWindow()
    if (!window) {
      log.error('Main window not found')
      return
    }

    IPC_EVENTS_MAIN.toggleTabsPosition.sendToWebContents(window.webContents)
  },

  toggleTheme: () => {
    const window = getMainWindow()
    if (!window) {
      log.error('Main window not found')
      return
    }

    IPC_EVENTS_MAIN.toggleTheme.sendToWebContents(window.webContents)
  },

  openAgenda: () => {
    const window = getMainWindow()
    if (!window) {
      log.error('Main window not found')
      return
    }

    IPC_EVENTS_MAIN.openAgenda.sendToWebContents(window.webContents)
  },

  openInSidebar: (url: string) => {
    const window = getMainWindow()
    if (!window) {
      log.error('Main window not found')
      return
    }

    IPC_EVENTS_MAIN.openInSidebar.sendToWebContents(window.webContents, url)
  },

  copyActiveTabURL: () => {
    const window = getMainWindow()
    if (!window) {
      log.error('Main window not found')
      return
    }

    IPC_EVENTS_MAIN.copyActiveTabUrl.sendToWebContents(window.webContents)
  },

  createNewTab: () => {
    const window = getMainWindow()
    if (!window) {
      log.error('Main window not found')
      return
    }

    IPC_EVENTS_MAIN.createNewTab.sendToWebContents(window.webContents)
  },

  closeActiveTab: () => {
    const window = getMainWindow()
    if (!window) {
      log.error('Main window not found')
      return
    }

    IPC_EVENTS_MAIN.closeActiveTab.sendToWebContents(window.webContents)
  },

  openOasis: () => {
    const window = getMainWindow()
    if (!window) {
      log.error('Main window not found')
      return
    }

    IPC_EVENTS_MAIN.openOasis.sendToWebContents(window.webContents)
  },

  startScreenshotPicker: () => {
    const window = getMainWindow()
    if (!window) {
      log.error('Main window not found')
      return
    }

    IPC_EVENTS_MAIN.startScreenshotPicker.sendToWebContents(window.webContents)
  },

  extensionModeChange: (mode: 'horizontal' | 'vertical') => {
    const window = getMainWindow()
    if (!window) {
      log.error('Main window not found')
      return
    }

    IPC_EVENTS_MAIN.extensionModeChange.sendToWebContents(window.webContents, mode)
  },

  openHistory: () => {
    const window = getMainWindow()
    if (!window) {
      log.error('Main window not found')
      return
    }

    IPC_EVENTS_MAIN.openHistory.sendToWebContents(window.webContents)
  },

  toggleRightSidebar: () => {
    const window = getMainWindow()
    if (!window) {
      log.error('Main window not found')
      return
    }

    IPC_EVENTS_MAIN.toggleRightSidebar.sendToWebContents(window.webContents)
  },

  toggleRightSidebarTab: (tab: RightSidebarTab) => {
    const window = getMainWindow()
    if (!window) {
      log.error('Main window not found')
      return
    }

    IPC_EVENTS_MAIN.toggleRightSidebarTab.sendToWebContents(window.webContents, tab)
  },

  reloadActiveTab: (force = false) => {
    const window = getMainWindow()
    if (!window) {
      log.error('Main window not found')
      return
    }

    IPC_EVENTS_MAIN.reloadActiveTab.sendToWebContents(window.webContents, force)
  },

  openDevTools: () => {
    const window = getMainWindow()
    if (!window) {
      log.error('Main window not found')
      return
    }

    IPC_EVENTS_MAIN.openDevTools.sendToWebContents(window.webContents)
  },

  openURL: (url: string, active: boolean, scopeId?: string) => {
    const window = getMainWindow()
    if (!window) {
      log.error('Main window not found')
      return
    }

    IPC_EVENTS_MAIN.openURL.sendToWebContents(window.webContents, { url, active, scopeId })
  },

  newWindowRequest: (details: NewWindowRequest) => {
    const window = getMainWindow()
    if (!window) {
      log.error('Main window not found')
      return
    }

    IPC_EVENTS_MAIN.newWindowRequest.sendToWebContents(window.webContents, {
      url: details.url,
      disposition: details.disposition,
      webContentsId: details.webContentsId
    })
  },

  userConfigSettingsChange(settings: UserSettings) {
    // const window = getMainWindow()
    // if (!window) {
    //   log.error('Main window not found')
    //   return
    // }

    // notify all windows
    const webContentViews = getWebContentsViews()
    const windows = [getMainWindow(), getSettingsWindow(), ...webContentViews]
    windows.forEach((window) => {
      if (
        !window ||
        (window instanceof BrowserWindow ? window.isDestroyed() : window.webContents.isDestroyed())
      )
        return

      IPC_EVENTS_MAIN.userConfigSettingsChange.sendToWebContents(window.webContents, settings)
    })
  },

  resetBackgroundImage() {
    const mainWindow = getMainWindow()
    if (!mainWindow) return
    IPC_EVENTS_MAIN.resetBackgroundImage.sendToWebContents(mainWindow.webContents)
  },

  importedFiles(files: string[]) {
    const mainWindow = getMainWindow()
    if (!mainWindow) return
    IPC_EVENTS_MAIN.importedFiles.sendToWebContents(mainWindow.webContents, files)
  },

  importBrowserHistory(type: BrowserType) {
    const mainWindow = getMainWindow()
    if (!mainWindow) return
    IPC_EVENTS_MAIN.importBrowserHistory.sendToWebContents(mainWindow.webContents, type)
  },

  importBrowserBookmarks(type: BrowserType) {
    const mainWindow = getMainWindow()
    if (!mainWindow) return
    IPC_EVENTS_MAIN.importBrowserBookmarks.sendToWebContents(mainWindow.webContents, type)
  },

  saveLink(url: string, spaceId?: string) {
    const window = getMainWindow()
    if (!window) {
      log.error('Main window not found')
      return
    }

    IPC_EVENTS_MAIN.saveLink.sendToWebContents(window.webContents, { url, spaceId })
  },

  updateViewBounds(viewId: string, bounds: Electron.Rectangle) {
    const window = getMainWindow()
    if (!window) {
      log.error('Main window not found')
      return
    }

    IPC_EVENTS_MAIN.updateViewBounds.sendToWebContents(window.webContents, { viewId, bounds })
  }
}
