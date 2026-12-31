/** URLs opened outside the app must be ordinary web links without embedded
 * credentials. File, shell, javascript and custom protocols stay denied. */
export function isAllowedExternalUrl(raw: string): boolean {
  try {
    const url = new URL(raw)
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password
  } catch { return false }
}

/** Development pages may navigate within their HTTP(S) origin. A packaged
 * file page may only change query/hash on the exact renderer entry file. */
export function isAllowedAppNavigation(currentRaw: string, targetRaw: string): boolean {
  try {
    const current = new URL(currentRaw)
    const target = new URL(targetRaw)
    if (target.username || target.password) return false
    if (current.protocol === 'file:') {
      return target.protocol === 'file:' && target.host === current.host && target.pathname === current.pathname
    }
    return ['http:', 'https:'].includes(current.protocol)
      && target.protocol === current.protocol
      && target.origin === current.origin
  } catch { return false }
}

/** Microphone capture is opt-in and belongs to one armed, foreground main frame. */
export function isAllowedMicrophoneCapture(input: { ownWindow: boolean; permission: string; mainFrame: boolean; currentUrl: string; requestingUrl?: string; mediaTypes: string[]; visible: boolean; focused: boolean; armed: boolean }): boolean {
  return input.ownWindow && input.permission === 'media' && input.mainFrame
    && !!input.currentUrl && input.requestingUrl === input.currentUrl
    && input.mediaTypes.length === 1 && input.mediaTypes[0] === 'audio'
    && input.visible && input.focused && input.armed
}
