import { NITOREL_PROFILE, getNitorelAccount } from './nitorelBridge'

/*
 * Dump, Marks and Day open in Surf's side panel, like the weekly agenda. The panel is
 * narrowed for *.nitorel.com pages (AppSidebar), so the apps show their mobile layout.
 * The panel uses the same `persist:horizon` session as the web tabs, so the nitorel.com
 * sign-in is shared. Signed out: the panel opens the Nitorel sign-in page instead.
 */

export type NitorelApp = 'dump' | 'marks' | 'day'

const APPS: Record<NitorelApp, string> = {
  dump: 'https://dump.nitorel.com',
  marks: 'https://marks.nitorel.com',
  day: 'https://day.nitorel.com/today'
}

export const isNitorelApp = (value: unknown): value is NitorelApp =>
  typeof value === 'string' && Object.hasOwn(APPS, value)

export async function openNitorelApp(app: NitorelApp, openInSidebar: (url: string) => void) {
  const signedIn = await getNitorelAccount().catch(() => null)
  openInSidebar(signedIn ? APPS[app] : NITOREL_PROFILE)
}
