import type {
  EditablePrompt,
  ElectronAppInfo,
  RightSidebarTab,
  UserConfig,
  UserSettings,
  DownloadDoneMessage,
  DownloadRequestMessage,
  DownloadUpdatedMessage,
  SFFSResource,
  SettingsWindowTab,
  BrowserType,
  WebContentsViewEvent,
  WebContentsViewManagerActionEvent,
  WebContentsViewActionEvent,
  ControlWindow
} from '@deta/types'
import { createIPCService, type IPCEvent } from './ipc'

export const ipcService = createIPCService()

export interface AdblockerStateChange {
  partition: string
  state: boolean
}

export interface BrowserFocusChange {
  state: 'focused' | 'unfocused'
}

export interface NewWindowRequest {
  url: string
  disposition?: Electron.HandlerDetails['disposition']
  webContentsId?: number
}

export interface OpenURL {
  url: string
  active: boolean
  scopeId?: string
}

export interface GetAdblockerState extends IPCEvent {
  payload: string
  output: boolean
}

export interface CaptureWebContents extends IPCEvent {
  payload: void
  output: string | null
}

export interface ShowOpenDialog extends IPCEvent {
  payload: Electron.OpenDialogOptions
  output: string[] | null
}

export interface GetUserConfig extends IPCEvent {
  payload: void
  output: UserConfig
}

export interface StartDrag {
  resourceId: string
  filePath: string
  fileType: string
}

export interface GetAppInfo extends IPCEvent {
  payload: void
  output: ElectronAppInfo
}

export interface InterceptRequestHeaders extends IPCEvent {
  payload: {
    urls: string[]
    partition: string
  }
  output: {
    url: string
    headers: Record<string, string>
  }
}

export interface ScreenshotPage extends IPCEvent {
  payload: { x: number; y: number; width: number; height: number }
  output: string
}

export interface WebviewReadResourceData extends IPCEvent {
  payload: { token: string; resourceId: string }
  output: Uint8Array
}

export interface TokenCreate extends IPCEvent {
  payload: any
  output: string
}

export interface DefaultBrowserCheck extends IPCEvent {
  payload: void
  output: boolean
}

export type NitorelAccountState =
  | { signedIn: false }
  | { signedIn: true; email: string; name: string }

export interface NitorelAccountGet extends IPCEvent {
  payload: void
  output: NitorelAccountState
}

export interface NitorelSignIn extends IPCEvent {
  payload: void
  output: NitorelAccountState | { error: string }
}

export interface NitorelSignOut extends IPCEvent {
  payload: void
  output: NitorelAccountState
}

export interface NitorelSyncRequestPayload {
  method: 'GET' | 'PUT' | 'DELETE'
  endpoint: 'files' | 'file'
  path?: string
  cursor?: string
  body?: string
  ifMatch?: string
  ifNoneMatch?: '*'
}

export interface NitorelSync extends IPCEvent {
  payload: NitorelSyncRequestPayload
  output: { status: number; etag: string | null; body: string }
}

export interface NitorelClipperSettings {
  marks: boolean
  vault: boolean
  local: boolean
  localFolder: string
  frontmatter: boolean
  tags: string
}

export interface NitorelClipOutcome {
  ok: boolean
  title: string
  results: { target: 'marks' | 'vault' | 'local'; ok: boolean; text: string }[]
}

export interface NitorelClip extends IPCEvent {
  payload: void
  output: NitorelClipOutcome
}

export interface NitorelClipperSettingsGet extends IPCEvent {
  payload: void
  output: NitorelClipperSettings
}

export interface NitorelClipperSettingsSet extends IPCEvent {
  payload: Partial<NitorelClipperSettings>
  output: NitorelClipperSettings
}

export interface NitorelClipPickFolder extends IPCEvent {
  payload: void
  output: NitorelClipperSettings
}

export interface NitorelClipOpenFolder extends IPCEvent {
  payload: void
  output: void
}

export type NitorelCaptureTarget = 'dump' | 'marks' | 'day'

export type NitorelCaptureResult =
  | { ok: true; status: 'saved' | 'duplicate' }
  | { ok: false; reason: 'signed-out' | 'failed'; detail?: string }

export interface NitorelCapture extends IPCEvent {
  payload: { target: NitorelCaptureTarget; text: string }
  output: NitorelCaptureResult
}

export type NitorelAgendaTask = {
  id: string
  project_id: string
  project: string
  title: string
  due_date: string | null
  done: boolean
}

export type NitorelAgendaProject = { id: string; title: string }

export type NitorelAgendaResult =
  | { ok: true; version: number; tasks: NitorelAgendaTask[]; projects: NitorelAgendaProject[] }
  | { ok: false; reason: 'signed-out' | 'disabled' | 'failed' }

export interface NitorelMarksAgenda extends IPCEvent {
  payload: void
  output: NitorelAgendaResult
}

export interface NitorelMarksTaskDone extends IPCEvent {
  payload: { version: number; project_id: string; id: string; done: boolean }
  output: 'ok' | 'conflict' | 'signed-out' | 'failed'
}

export interface NitorelMarksTaskCreate extends IPCEvent {
  payload: { version: number; project_id: string; title: string; due_date: string | null }
  output: 'ok' | 'conflict' | 'signed-out' | 'failed'
}

export type SpaceBasicData = {
  id: string
  name: string
  pinned: boolean
  linked: boolean
}

export type UpdateViewBounds = {
  viewId: string
  bounds: Electron.Rectangle
}

const IPC_EVENTS = ipcService.registerEvents({
  // events that don't return a value
  updateTrafficLights: ipcService.addEvent<boolean>('update-traffic-lights'),
  restartApp: ipcService.addEvent<void>('restart-app'),
  startDrag: ipcService.addEvent<StartDrag>('start-drag'),
  setAdblockerState: ipcService.addEvent<AdblockerStateChange>('set-adblocker-state'),
  appReady: ipcService.addEvent<void>('app-ready'),
  downloadRequest: ipcService.addEvent<DownloadRequestMessage>('download-request'),
  downloadUpdated: ipcService.addEvent<DownloadUpdatedMessage>('download-updated'),
  downloadDone: ipcService.addEvent<DownloadDoneMessage>('download-done'),
  updateUserConfigSettings: ipcService.addEvent<Partial<UserSettings>>(
    'store-user-config-settings'
  ),
  updateUserConfig: ipcService.addEvent<Partial<UserConfig>>('store-user-config'),
  userConfigSettingsChange: ipcService.addEvent<UserSettings>('user-config-settings-change'),
  updateInitializedTabs: ipcService.addEvent<boolean>('update-initialized-tabs'),
  useAsDefaultBrowser: ipcService.addEvent<void>('use-as-default-browser'),
  setPrompts: ipcService.addEvent<EditablePrompt[]>('set-prompts'),
  requestPrompts: ipcService.addEvent<void>('request-prompts'),
  resetPrompt: ipcService.addEvent<string>('reset-prompt'),
  updatePrompt: ipcService.addEvent<Pick<EditablePrompt, 'id' | 'content'>>('update-prompt'),
  openCheatSheet: ipcService.addEvent<void>('open-cheat-sheet'),
  openChangelog: ipcService.addEvent<void>('open-changelog'),
  openShortcutsPage: ipcService.addEvent<void>('open-shortcuts-page'),
  openInvitePage: ipcService.addEvent<void>('open-invite-page'),
  openFeedbackPage: ipcService.addEvent<void>('open-feedback-page'),
  openWelcomePage: ipcService.addEvent<void>('open-welcome-page'),
  openImporter: ipcService.addEvent<void>('open-importer'),
  browserFocusChange: ipcService.addEvent<BrowserFocusChange>('browser-focus-change'),
  adBlockerStateChange: ipcService.addEvent<AdblockerStateChange>('adblocker-state-change'),
  toggleSidebar: ipcService.addEvent<boolean | undefined>('toggle-sidebar'),
  toggleNotebookSidebar: ipcService.addEvent<{ open: boolean }>('toggle-notebook-sidebar'),
  toggleTabsPosition: ipcService.addEvent<void>('toggle-tabs-position'),
  toggleTheme: ipcService.addEvent<void>('toggle-theme'),
  copyActiveTabUrl: ipcService.addEvent<void>('copy-active-tab-url'),
  openAgenda: ipcService.addEvent<void>('open-agenda'),
  openInSidebar: ipcService.addEvent<string>('open-in-sidebar'),
  createNewTab: ipcService.addEvent<void>('create-new-tab'),
  closeActiveTab: ipcService.addEvent<void>('close-active-tab'),
  openOasis: ipcService.addEvent<void>('open-oasis'),
  startScreenshotPicker: ipcService.addEvent<void>('start-screenshot-picker'),
  toggleRightSidebar: ipcService.addEvent<void>('toggle-right-sidebar'),
  toggleRightSidebarTab: ipcService.addEvent<RightSidebarTab>('toggle-right-sidebar-tab'),
  reloadActiveTab: ipcService.addEvent<boolean>('reload-active-tab'),
  openDevTools: ipcService.addEvent<void>('open-dev-tools'),
  trackpadScrollStart: ipcService.addEvent<void>('trackpad-scroll-start'),
  trackpadScrollStop: ipcService.addEvent<void>('trackpad-scroll-stop'),
  newWindowRequest: ipcService.addEvent<NewWindowRequest>('new-window-request'),
  openURL: ipcService.addEvent<OpenURL>('open-url'),
  openHistory: ipcService.addEvent<void>('open-history'),
  controlWindow: ipcService.addEvent<ControlWindow>('control-window'),
  openSettings: ipcService.addEvent<SettingsWindowTab | undefined>('open-settings'),
  openResourceLocally: ipcService.addEvent<string>('open-resource-locally'),
  exportResource: ipcService.addEvent<string>('export-resource'),
  showAppMenuPopup: ipcService.addEvent<void>('show-app-menu-popup'),
  resetBackgroundImage: ipcService.addEvent<void>('reset-background-image'),
  importedFiles: ipcService.addEvent<string[]>('imported-files'),
  importBrowserHistory: ipcService.addEvent<BrowserType>('import-browser-history'),
  importBrowserBookmarks: ipcService.addEvent<BrowserType>('import-browser-bookmarks'),
  setSurfBackendHealth: ipcService.addEvent<boolean>('set-surf-backend-health'),
  setActiveTabWebContentsId: ipcService.addEvent<number>('set-active-tab-webcontents-id'),
  closeTabWebContentsId: ipcService.addEvent<number>('close-tab-webcontents-id'),
  saveLink: ipcService.addEvent<{ url: string; spaceId?: string }>('save-link'),
  updateSpacesList: ipcService.addEvent<SpaceBasicData[]>('update-spaces-list'),
  setupVerificationCode: ipcService.addEvent<string>('setup-verification-code'),
  webContentsViewEvent: ipcService.addEvent<WebContentsViewEvent>('webcontentsview-event'),
  focusMainRenderer: ipcService.addEvent<void>('focus-main-renderer'),
  updateViewBounds: ipcService.addEvent<UpdateViewBounds>('update-view-bounds'),

  // events that return a value
  getAdblockerState: ipcService.addEventWithReturn<GetAdblockerState>('get-adblocker-state'),
  captureWebContents: ipcService.addEventWithReturn<CaptureWebContents>('capture-web-contents'),
  getUserConfig: ipcService.addEventWithReturn<GetUserConfig>('get-user-config'),
  getAppInfo: ipcService.addEventWithReturn<GetAppInfo>('get-app-info'),
  interceptRequestHeaders: ipcService.addEventWithReturn<InterceptRequestHeaders>(
    'intercept-request-headers'
  ),
  screenshotPage: ipcService.addEventWithReturn<ScreenshotPage>('screenshot-page'),
  tokenCreate: ipcService.addEventWithReturn<TokenCreate>('token-create'),
  webviewReadResourceData: ipcService.addEventWithReturn<WebviewReadResourceData>(
    'webview-read-resource-data'
  ),
  isDefaultBrowser: ipcService.addEventWithReturn<DefaultBrowserCheck>('is-default-browser'),
  nitorelAccountGet: ipcService.addEventWithReturn<NitorelAccountGet>('nitorel-account-get'),
  nitorelSignIn: ipcService.addEventWithReturn<NitorelSignIn>('nitorel-sign-in'),
  nitorelSignOut: ipcService.addEventWithReturn<NitorelSignOut>('nitorel-sign-out'),
  nitorelSync: ipcService.addEventWithReturn<NitorelSync>('nitorel-sync'),
  nitorelCapture: ipcService.addEventWithReturn<NitorelCapture>('nitorel-capture'),
  nitorelOpenApp: ipcService.addEvent<NitorelCaptureTarget>('nitorel-open-app'),
  nitorelMarksAgenda: ipcService.addEventWithReturn<NitorelMarksAgenda>('nitorel-marks-agenda'),
  nitorelMarksTaskDone:
    ipcService.addEventWithReturn<NitorelMarksTaskDone>('nitorel-marks-task-done'),
  nitorelMarksTaskCreate: ipcService.addEventWithReturn<NitorelMarksTaskCreate>(
    'nitorel-marks-task-create'
  ),
  nitorelClip: ipcService.addEventWithReturn<NitorelClip>('nitorel-clip'),
  nitorelClipperSettingsGet: ipcService.addEventWithReturn<NitorelClipperSettingsGet>(
    'nitorel-clipper-settings-get'
  ),
  nitorelClipperSettingsSet: ipcService.addEventWithReturn<NitorelClipperSettingsSet>(
    'nitorel-clipper-settings-set'
  ),
  nitorelClipPickFolder: ipcService.addEventWithReturn<NitorelClipPickFolder>(
    'nitorel-clip-pick-folder'
  ),
  nitorelClipOpenFolder: ipcService.addEventWithReturn<NitorelClipOpenFolder>(
    'nitorel-clip-open-folder'
  ),
  showOpenDialog: ipcService.addEventWithReturn<ShowOpenDialog>('show-open-dialog'),

  // WebContentsView events
  webContentsViewManagerAction: ipcService.addEventWithReturn<WebContentsViewManagerActionEvent>(
    'webcontentsview-manager-action'
  ),
  webContentsViewAction:
    ipcService.addEventWithReturn<WebContentsViewActionEvent>('webcontentsview-action')
})

export const IPC_EVENTS_MAIN = IPC_EVENTS.main
export const IPC_EVENTS_RENDERER = IPC_EVENTS.renderer
