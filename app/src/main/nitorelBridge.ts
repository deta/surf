import { BrowserWindow, Notification, session } from 'electron'
import { randomUUID } from 'crypto'
import { useLogScope } from '@deta/utils'

/*
 * Nitorel bridge: sends what the user picks in Nitorel Surf to their Nitorel account.
 *
 * Nitorel's capture APIs (Dump, Marks) are origin-locked to https://nitorel.com and
 * authenticate with the shared .nitorel.com session cookie. Nitorel Surf's web tabs use the
 * `persist:horizon` session, so signing in at nitorel.com/profil in a normal tab is
 * enough. The requests run inside a hidden window on a static nitorel.com page in that
 * same session: real origin, real cookies, no token stored by Nitorel Surf.
 */

const log = useLogScope('Nitorel Bridge')

export const NITOREL_ORIGIN = 'https://nitorel.com'
export const NITOREL_PROFILE = 'https://nitorel.com/profil'
const BRIDGE_PAGE = 'https://nitorel.com/robots.txt'
const AUTH_SESSION = 'https://auth.nitorel.com/api/auth/get-session'
const DUMP_CAPTURE = 'https://dump.nitorel.com/api/dump/capture'
const MARKS_CAPTURE = 'https://marks.nitorel.com/api/marks/capture'
const MARKS_PROJECTS = 'https://marks.nitorel.com/api/marks/one/projects'
const DAY_ENTRIES = 'https://day.nitorel.com/api/one/entries'
const TEXT_MAX = 2000
const DAY_TEXT_MAX = 20_000
const REQUEST_TIMEOUT_MS = 10_000

export type BridgeResult =
  | { ok: true; status: 'saved' | 'duplicate' }
  | { ok: false; reason: 'signed-out' | 'failed'; detail?: string }

type FetchAnswer = { status: number; body: unknown }

let bridgeWindow: BrowserWindow | null = null
let bridgeReady: Promise<BrowserWindow> | null = null

function getBridge(): Promise<BrowserWindow> {
  if (bridgeWindow && !bridgeWindow.isDestroyed() && bridgeReady) return bridgeReady

  bridgeWindow = new BrowserWindow({
    show: false,
    width: 400,
    height: 300,
    skipTaskbar: true,
    webPreferences: {
      session: session.fromPartition('persist:horizon'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      javascript: true
    }
  })
  const win = bridgeWindow

  // This hidden window is a credentialed transport, not a browser tab.
  // Only the explicit loadURL below may navigate it; deny renderer navigation,
  // server redirects and popups before loading any remote content.
  win.webContents.on('will-navigate', (event) => event.preventDefault())
  win.webContents.on('will-redirect', (event) => event.preventDefault())
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))

  win.on('closed', () => {
    if (bridgeWindow === win) {
      bridgeWindow = null
      bridgeReady = null
    }
  })

  bridgeReady = win
    .loadURL(BRIDGE_PAGE)
    .then(() => {
      if (win.webContents.getURL() !== BRIDGE_PAGE) {
        throw new Error('Unexpected Nitorel bridge page')
      }
      return win
    })
    .catch((err) => {
      log.error('bridge page failed to load', err)
      if (!win.isDestroyed()) win.destroy()
      throw err
    })
  return bridgeReady
}

/** Runs one credentialed fetch from the nitorel.com origin. */
async function bridgeFetch(
  url: string,
  init: { method: 'GET' | 'POST'; body?: unknown }
): Promise<FetchAnswer> {
  const win = await getBridge()
  // Fail closed if the bridge no longer points to the expected document.
  if (win.isDestroyed() || win.webContents.getURL() !== BRIDGE_PAGE) {
    if (!win.isDestroyed()) win.destroy()
    throw new Error('Unexpected Nitorel bridge page')
  }
  const script = `(async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ${REQUEST_TIMEOUT_MS});
    try {
      const response = await fetch(${JSON.stringify(url)}, {
        method: ${JSON.stringify(init.method)},
        credentials: 'include',
        cache: 'no-store',
        headers: ${init.body !== undefined ? "{ 'content-type': 'application/json' }" : '{}'},
        ${init.body !== undefined ? `body: ${JSON.stringify(JSON.stringify(init.body))},` : ''}
        signal: controller.signal
      });
      let body = null;
      try { body = await response.json(); } catch {}
      return { status: response.status, body };
    } catch (error) {
      return { status: 0, body: String(error) };
    } finally {
      clearTimeout(timer);
    }
  })()`
  return (await win.webContents.executeJavaScript(script, true)) as FetchAnswer
}

/** The signed-in Nitorel user id, or null when signed out. */
export async function getNitorelAccount(): Promise<{ id: string; email: string } | null> {
  const answer = await bridgeFetch(AUTH_SESSION, { method: 'GET' })
  if (answer.status !== 200) return null
  const user = (answer.body as { user?: { id?: unknown; email?: unknown } } | null)?.user
  if (!user || typeof user.id !== 'string' || !user.id) return null
  return { id: user.id, email: typeof user.email === 'string' ? user.email : '' }
}

function isWebUrl(url: string): boolean {
  return /^https?:\/\//i.test(url)
}

/** Saves a link into the Marks inbox (server de-duplicates by URL). */
export async function saveToMarks(url: string, note = ''): Promise<BridgeResult> {
  if (!isWebUrl(url)) return { ok: false, reason: 'failed', detail: 'not_a_web_page' }
  try {
    const account = await getNitorelAccount()
    if (!account) return { ok: false, reason: 'signed-out' }
    const answer = await bridgeFetch(
      `${MARKS_CAPTURE}?${new URLSearchParams({ account: account.id })}`,
      {
        method: 'POST',
        body: { url: url.trim().slice(0, TEXT_MAX), note: note.trim().slice(0, TEXT_MAX) }
      }
    )
    if (answer.status === 401) return { ok: false, reason: 'signed-out' }
    const status = (answer.body as { status?: unknown } | null)?.status
    if (
      answer.status >= 200 &&
      answer.status < 300 &&
      (status === 'saved' || status === 'duplicate')
    )
      return { ok: true, status }
    return { ok: false, reason: 'failed', detail: `http_${answer.status}` }
  } catch (err) {
    log.error('saveToMarks failed', err)
    return { ok: false, reason: 'failed', detail: String(err) }
  }
}

/** Appends a note to the Dump inbox with a fresh operation id. */
export async function sendToDump(text: string): Promise<BridgeResult> {
  const clean = text.trim().slice(0, TEXT_MAX)
  if (!clean) return { ok: false, reason: 'failed', detail: 'empty' }
  try {
    const account = await getNitorelAccount()
    if (!account) return { ok: false, reason: 'signed-out' }
    const answer = await bridgeFetch(
      `${DUMP_CAPTURE}?${new URLSearchParams({ account: account.id })}`,
      { method: 'POST', body: { text: clean, operation_id: `surf-${randomUUID()}` } }
    )
    if (answer.status === 401) return { ok: false, reason: 'signed-out' }
    if (answer.status >= 200 && answer.status < 300) return { ok: true, status: 'saved' }
    return { ok: false, reason: 'failed', detail: `http_${answer.status}` }
  } catch (err) {
    log.error('sendToDump failed', err)
    return { ok: false, reason: 'failed', detail: String(err) }
  }
}

/** Adds a new entry to today's Day log (local date). */
export async function sendToDay(text: string): Promise<BridgeResult> {
  const clean = text.trim().slice(0, DAY_TEXT_MAX)
  if (!clean) return { ok: false, reason: 'failed', detail: 'empty' }
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
  try {
    const account = await getNitorelAccount()
    if (!account) return { ok: false, reason: 'signed-out' }
    const answer = await bridgeFetch(
      `${DAY_ENTRIES}?${new URLSearchParams({ account: account.id, date })}`,
      { method: 'POST', body: { id: randomUUID(), action: 'create', text: clean, mood: null } }
    )
    if (answer.status === 401) return { ok: false, reason: 'signed-out' }
    if (answer.status >= 200 && answer.status < 300) return { ok: true, status: 'saved' }
    return { ok: false, reason: 'failed', detail: `http_${answer.status}` }
  } catch (err) {
    log.error('sendToDay failed', err)
    return { ok: false, reason: 'failed', detail: String(err) }
  }
}

/** Builds a Dump note from a selection: quote, then where it came from. */
export type MarksAgendaTask = {
  id: string
  project_id: string
  project: string
  title: string
  due_date: string | null
  done: boolean
}

export type MarksAgendaProject = { id: string; title: string }

export type MarksAgendaResult =
  | { ok: true; version: number; tasks: MarksAgendaTask[]; projects: MarksAgendaProject[] }
  | { ok: false; reason: 'signed-out' | 'disabled' | 'failed' }

const isDay = (v: unknown) => v === null || (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v))

/** Marks tasks of the signed-in user, for the sidebar agenda. */
export async function getMarksAgenda(): Promise<MarksAgendaResult> {
  try {
    const account = await getNitorelAccount()
    if (!account) return { ok: false, reason: 'signed-out' }
    const answer = await bridgeFetch(
      `${MARKS_PROJECTS}?${new URLSearchParams({ account: account.id })}`,
      { method: 'GET' }
    )
    if (answer.status === 401 || answer.status === 409) return { ok: false, reason: 'signed-out' }
    if (answer.status === 404) return { ok: false, reason: 'disabled' }
    const body = answer.body as { version?: unknown; projects?: unknown; tasks?: unknown } | null
    if (
      answer.status !== 200 ||
      !body ||
      !Number.isSafeInteger(body.version) ||
      !Array.isArray(body.projects) ||
      !Array.isArray(body.tasks)
    )
      return { ok: false, reason: 'failed' }

    const projects = new Map<string, string>()
    // Projects a task can be added to: the server refuses archived ones, finished ones are skipped.
    const openProjects: MarksAgendaProject[] = []
    for (const p of body.projects as Array<Record<string, unknown>>) {
      if (!p || typeof p.id !== 'string' || typeof p.title !== 'string') continue
      projects.set(p.id, p.title)
      if (p.status !== 'archived' && p.status !== 'done')
        openProjects.push({ id: p.id, title: p.title })
    }
    const tasks: MarksAgendaTask[] = []
    for (const t of body.tasks as Array<Record<string, unknown>>) {
      if (
        !t ||
        typeof t.id !== 'string' ||
        typeof t.project_id !== 'string' ||
        typeof t.title !== 'string' ||
        typeof t.done !== 'boolean' ||
        !isDay(t.due_date)
      )
        continue
      tasks.push({
        id: t.id,
        project_id: t.project_id,
        project: projects.get(t.project_id) ?? '',
        title: t.title,
        due_date: (t.due_date as string | null) ?? null,
        done: t.done
      })
    }
    return { ok: true, version: body.version as number, tasks, projects: openProjects }
  } catch (err) {
    log.error('getMarksAgenda failed', err)
    return { ok: false, reason: 'failed' }
  }
}

/** Marks a Marks task done or not done. A stale version answers 'conflict'. */
export async function setMarksTaskDone(input: {
  version: number
  project_id: string
  id: string
  done: boolean
}): Promise<'ok' | 'conflict' | 'signed-out' | 'failed'> {
  try {
    const account = await getNitorelAccount()
    if (!account) return 'signed-out'
    const answer = await bridgeFetch(
      `${MARKS_PROJECTS}?${new URLSearchParams({ account: account.id })}`,
      {
        method: 'POST',
        body: {
          action: 'set_task_done',
          project_id: input.project_id,
          id: input.id,
          done: input.done,
          version: input.version
        }
      }
    )
    if (answer.status === 409) return 'conflict'
    if (answer.status === 401) return 'signed-out'
    const ok = (answer.body as { ok?: unknown } | null)?.ok === true
    return answer.status >= 200 && answer.status < 300 && ok ? 'ok' : 'failed'
  } catch (err) {
    log.error('setMarksTaskDone failed', err)
    return 'failed'
  }
}

export const MARKS_TASK_TITLE_MAX = 300

/** Adds a task to a Marks project. A stale version answers 'conflict'. */
export async function createMarksTask(input: {
  version: number
  project_id: string
  title: string
  due_date: string | null
}): Promise<'ok' | 'conflict' | 'signed-out' | 'failed'> {
  try {
    const account = await getNitorelAccount()
    if (!account) return 'signed-out'
    const answer = await bridgeFetch(
      `${MARKS_PROJECTS}?${new URLSearchParams({ account: account.id })}`,
      {
        method: 'POST',
        body: {
          action: 'create_task',
          project_id: input.project_id,
          title: input.title,
          due_date: input.due_date,
          version: input.version
        }
      }
    )
    if (answer.status === 409) return 'conflict'
    if (answer.status === 401) return 'signed-out'
    const ok = (answer.body as { ok?: unknown } | null)?.ok === true
    return answer.status >= 200 && answer.status < 300 && ok ? 'ok' : 'failed'
  } catch (err) {
    log.error('createMarksTask failed', err)
    return 'failed'
  }
}

export function selectionNote(selection: string, title: string, url: string): string {
  const source = [title.trim(), isWebUrl(url) ? url : ''].filter(Boolean).join(' · ')
  const tail = source ? `\n\nKaynak: ${source}` : ''
  const room = Math.max(0, TEXT_MAX - tail.length - 2)
  const quote = selection.trim().slice(0, room)
  return `> ${quote.replace(/\n/g, '\n> ')}${tail}`.slice(0, TEXT_MAX)
}

export function notifyResult(
  target: 'Marks' | 'Dump',
  result: BridgeResult,
  openProfile: () => void
) {
  let title: string
  let body: string
  if (result.ok) {
    title = `Nitorel ${target}`
    body = result.status === 'duplicate' ? 'Bu bağlantı zaten kayıtlı.' : 'Kaydedildi.'
  } else if (result.reason === 'signed-out') {
    title = 'Nitorel oturumu yok'
    body = 'nitorel.com/profil açılıyor: giriş yapıp tekrar dene.'
    openProfile()
  } else {
    title = `Nitorel ${target}: kaydedilemedi`
    body = result.detail ? `Hata: ${result.detail}` : 'Bağlantı kurulamadı.'
  }
  if (Notification.isSupported()) new Notification({ title, body, silent: true }).show()
  log.log(title, body)
}
