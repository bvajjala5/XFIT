// Lightweight client hints for the iPhone web-app path. Keep this module free
// of DOM access at import time so Node tests can cover the detection rules.

export function isIOSDevice({ userAgent = '', platform = '', maxTouchPoints = 0 } = {}) {
  const ua = String(userAgent || '')
  if (/iPhone|iPad|iPod/i.test(ua)) return true
  // iPadOS 13+ reports a desktop Mac user agent, but touch is still present.
  return platform === 'MacIntel' && Number(maxTouchPoints) > 1
}

export function isInAppBrowser(userAgent = '') {
  const ua = String(userAgent || '')
  return /Instagram|FBAN|FBAV|FB_IAB|TikTok|BytedanceWebview|Snapchat|Line\//i.test(ua)
}

function matchesStandalone(matchMedia) {
  if (typeof matchMedia !== 'function') return false
  try {
    return Boolean(matchMedia('(display-mode: standalone)')?.matches)
  } catch {
    return false
  }
}

export function getIOSInstallContext({
  userAgent = '',
  platform = '',
  maxTouchPoints = 0,
  standalone = false,
  matchMedia = null,
} = {}) {
  const ua = String(userAgent || '')
  const isIOS = isIOSDevice({ userAgent: ua, platform, maxTouchPoints })
  if (!isIOS) {
    return { isIOS: false, standalone: false, inAppBrowser: false, isSafari: false }
  }
  const inAppBrowser = isInAppBrowser(ua)
  const otherBrowser = /CriOS|FxiOS|EdgiOS|OPiOS|GSA\//i.test(ua)
  return {
    isIOS: true,
    standalone: Boolean(standalone) || matchesStandalone(matchMedia),
    inAppBrowser,
    isSafari: !inAppBrowser && !otherBrowser && /Safari/i.test(ua),
  }
}

/** Read the live browser environment once per render/caller. */
export function readIOSInstallContext() {
  if (typeof navigator === 'undefined') {
    return getIOSInstallContext()
  }
  const matchMedia = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia.bind(window)
    : null
  return getIOSInstallContext({
    userAgent: navigator.userAgent || '',
    platform: navigator.platform || '',
    maxTouchPoints: navigator.maxTouchPoints || 0,
    standalone: navigator.standalone === true,
    matchMedia,
  })
}
