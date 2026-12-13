/** Shared rules for Electron's permission check and request callbacks. */
export function getUrlOrigin(url: string): string | null {
  try {
    const origin = new URL(url).origin
    return origin === 'null' ? null : origin
  } catch {
    return null
  }
}

type PermissionDetails = { mediaType?: unknown; mediaTypes?: unknown }

export function normalizePermissionType(type: string, details: PermissionDetails): string {
  if (type !== 'media') return type
  const types = Array.isArray(details.mediaTypes) ? details.mediaTypes : [details.mediaType]
  const audio = types.includes('audio')
  const video = types.includes('video')
  if (audio && video) return 'media:audio:video'
  if (audio) return 'media:audio'
  if (video) return 'media:video'
  return type
}

export function shouldShortCircuit(permission: string): boolean | null {
  switch (permission) {
    case 'screen-wake-lock':
    case 'fullscreen':
    case 'clipboard-sanitized-write':
    case 'mediaKeySystem':
      return true
    case 'pointerLock':
    case 'keyboardLock':
      return null // Explicit site consent via request handler.
    // Background probes (fingerprinting / analytics) that sites fire on load
    // with no user intent. Deny silently instead of nagging with a dialog.
    case 'sensors':
    case 'system-wake-lock':
    case 'idle-detection':
    case 'storage-access':
    case 'top-level-storage-access':
    case 'display-capture':
    case 'midi':
    case 'hid':
    case 'usb':
    case 'serial':
    case 'bluetooth':
      return false
    default:
      return null
  }
}

export function checkPermission(
  type: string,
  requestingOrigin: string,
  details: PermissionDetails,
  decisions: Record<string, Record<string, boolean>> | undefined
): boolean {
  const origin = getUrlOrigin(requestingOrigin)
  if (origin === null) return false
  const permission = normalizePermissionType(type, details)
  const policy = shouldShortCircuit(permission)
  if (policy !== null) return policy
  // External URL scheme validation and consent belong to the request handler.
  if (permission === 'openExternal') return false
  // Unknown media checks must not inherit a broad legacy media grant.
  if (permission === 'media') return false
  return decisions?.[origin]?.[permission] === true
}
