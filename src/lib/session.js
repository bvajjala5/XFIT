// A tiny local hint that a Firebase session existed on this device. Firebase
// already persists the real auth token; this flag only lets the public home
// route show a short loader while Firebase restores the session instead of
// flashing the marketing page to a signed-in visitor.
export const SESSION_HINT_KEY = 'xfit-has-session'
const SESSION_UID_KEY = 'xfit-session-uid'
const PENDING_VERIFICATION_KEY = 'xfit-pending-email-verification'

export function hasSessionHint() {
  try {
    return localStorage.getItem(SESSION_HINT_KEY) === '1'
  } catch {
    return false
  }
}

export function getSessionUid() {
  try {
    return localStorage.getItem(SESSION_UID_KEY) || ''
  } catch {
    return ''
  }
}

export function markSessionHint(uid = '') {
  try {
    localStorage.setItem(SESSION_HINT_KEY, '1')
    if (uid) localStorage.setItem(SESSION_UID_KEY, String(uid))
  } catch {
    /* Storage can be unavailable in private modes; auth still works. */
  }
}

export function clearSessionHint() {
  try {
    localStorage.removeItem(SESSION_HINT_KEY)
    localStorage.removeItem(SESSION_UID_KEY)
    localStorage.removeItem(PENDING_VERIFICATION_KEY)
  } catch {
    /* Ignore storage failures. */
  }
}

// Remember that the restored session still needs email verification. The
// public-home loader falls back to an offline stub when Firebase is slow, and
// this keeps an unverified email account from slipping past the gate offline.
export function markPendingVerification() {
  try {
    localStorage.setItem(PENDING_VERIFICATION_KEY, '1')
  } catch {
    /* Storage can be unavailable in private modes; online auth still gates. */
  }
}

export function clearPendingVerification() {
  try {
    localStorage.removeItem(PENDING_VERIFICATION_KEY)
  } catch {
    /* Ignore storage failures. */
  }
}

export function hasPendingVerification() {
  try {
    return localStorage.getItem(PENDING_VERIFICATION_KEY) === '1'
  } catch {
    return false
  }
}
