// First-run sequencing helpers: the AI guided tour comes first (including the
// check-in flow), then notification/health prompts appear only after the
// related activity. Pure storage helpers stay Node-testable.

export const TOUR_DONE_KEY = 'xfit_guided_tour_v1'
export const CONTEXT_PROMPT_EVENT = 'xfit-context-prompt'
export const PROMPT_DELAY_MS = 900

export const notifPendingKey = (uid) => `xfit_notif_prompt_pending:${uid}`
export const healthPendingKey = (uid) => `xfit_health_prompt_pending:${uid}`
export const notifDismissedKey = (uid) => `xfit_notif_dismissed_${uid}`
export const termsAgreedKey = (uid) => `xfit_terms_agreed_${uid}`

const NOTIFICATION_SOURCES = new Set(['tour', 'checkin', 'workout', 'run', 'meal', 'goal'])
const HEALTH_SOURCES = new Set(['checkin', 'workout', 'run'])

function resolveStorage(storage) {
  if (storage) return storage
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null
  } catch {
    return null
  }
}

export function isTourDone(storage) {
  const store = resolveStorage(storage)
  try { return store?.getItem(TOUR_DONE_KEY) === '1' } catch { return false }
}

export function markTourDone(storage) {
  const store = resolveStorage(storage)
  if (!store) return false
  try {
    store.setItem(TOUR_DONE_KEY, '1')
    return true
  } catch {
    return false
  }
}

export function markPromptPending(uid, prompt, storage) {
  const store = resolveStorage(storage)
  if (!uid || !store) return false
  const key = prompt === 'health' ? healthPendingKey(uid) : notifPendingKey(uid)
  try {
    store.setItem(key, '1')
    return true
  } catch {
    return false
  }
}

export function hasPendingPrompt(uid, prompt, storage) {
  const store = resolveStorage(storage)
  if (!uid || !store) return false
  const key = prompt === 'health' ? healthPendingKey(uid) : notifPendingKey(uid)
  try { return store.getItem(key) === '1' } catch { return false }
}

export function clearPendingPrompt(uid, prompt, storage) {
  const store = resolveStorage(storage)
  if (!uid || !store) return false
  const key = prompt === 'health' ? healthPendingKey(uid) : notifPendingKey(uid)
  try {
    if (typeof store.removeItem === 'function') store.removeItem(key)
    else store.setItem(key, '')
    return true
  } catch {
    return false
  }
}

function emitPromptChanged(source) {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent(CONTEXT_PROMPT_EVENT, { detail: { source } }))
}

/**
 * Record a real user action. Notifications are relevant after any task;
 * health-connect is relevant after check-ins and workouts/runs.
 */
export function noteActivityCompleted(uid, source = 'activity', { storage } = {}) {
  if (!uid) return
  const store = resolveStorage(storage)
  if (!store) return
  quietPrompts(uid, store)
  if (NOTIFICATION_SOURCES.has(source)) markPromptPending(uid, 'notifications', store)
  if (HEALTH_SOURCES.has(source)) markPromptPending(uid, 'health', store)
  if (!storage) emitPromptChanged(source)
}

export function noteTourCompleted(uid, options = {}) {
  return noteActivityCompleted(uid, 'tour', options)
}

export function notifyPromptChanged(source = 'refresh') {
  emitPromptChanged(source)
}

/**
 * Decide the next contextual prompt once the tour/check-in and other blocking
 * UI have finished. Stale pending flags are cleared so they cannot linger.
 */
export function resolveContextPrompt({
  uid,
  storage,
  onboardingComplete = false,
  termsAgreed = false,
  tourDone = false,
  currentPopup = null,
  manualCheckin = false,
  showOnboarding = false,
  notificationPermission = 'unsupported',
  notificationDismissed = false,
  healthPromptSeen = false,
  healthPromptDismissed = false,
  healthSources = [],
  healthConnected = false,
} = {}) {
  const store = resolveStorage(storage)
  if (!uid || !store) return 'none'
  if (!onboardingComplete || !termsAgreed || !tourDone) return 'none'
  if (showOnboarding || manualCheckin || currentPopup) return 'none'

  if (hasPendingPrompt(uid, 'notifications', store)) {
    if (notificationPermission === 'default' && !notificationDismissed) {
      return 'notifications'
    }
    clearPendingPrompt(uid, 'notifications', store)
  }

  if (hasPendingPrompt(uid, 'health', store)) {
    const hasHealthSource = Array.isArray(healthSources) && healthSources.length > 0
    if (healthPromptSeen || healthPromptDismissed || hasHealthSource || healthConnected) {
      clearPendingPrompt(uid, 'health', store)
    } else {
      return 'health'
    }
  }
  return 'none'
}

export function quietPrompts(uid, storage, now = Date.now()) {
  try { resolveStorage(storage)?.setItem('xfit_quiet:' + uid, String(now + 30 * 60_000)) } catch { /* private browsing */ }
}

export function promptsPaused(uid, storage, now = Date.now()) {
  try { return Number(resolveStorage(storage)?.getItem('xfit_quiet:' + uid)) > now }
  catch { return true }
}

export function notificationPaused(uid, storage, now = Date.now()) {
  try {
    const value = resolveStorage(storage)?.getItem(notifDismissedKey(uid))
    return value === '1' || Number(value) > now
  } catch { return true }
}

export function snoozeNotifications(uid, storage, now = Date.now()) {
  try { resolveStorage(storage)?.setItem(notifDismissedKey(uid), String(now + 7 * 86400000)) } catch { /* private browsing */ }
}
