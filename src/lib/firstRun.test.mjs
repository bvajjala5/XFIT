import test from 'node:test'
import assert from 'node:assert/strict'
import {
  promptsPaused, quietPrompts, notificationPaused, snoozeNotifications,
  TOUR_DONE_KEY,
  clearPendingPrompt,
  hasPendingPrompt,
  isTourDone,
  markTourDone,
  markPromptPending,
  noteActivityCompleted,
  noteTourCompleted,
  resolveContextPrompt,
} from './firstRun.js'

function memoryStorage(seed = {}) {
  const map = new Map(Object.entries(seed))
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)) },
    removeItem: (key) => { map.delete(key) },
  }
}

const ready = {
  onboardingComplete: true,
  termsAgreed: true,
  tourDone: true,
  currentPopup: null,
  manualCheckin: false,
  showOnboarding: false,
  notificationPermission: 'default',
  notificationDismissed: false,
  healthPromptSeen: false,
  healthPromptDismissed: false,
  healthSources: [],
  healthConnected: false,
}

test('tour done marker persists through the shared key', () => {
  const storage = memoryStorage()
  assert.equal(isTourDone(storage), false)
  assert.equal(markTourDone(storage), true)
  assert.equal(isTourDone(storage), true)
  assert.equal(storage.getItem(TOUR_DONE_KEY), '1')
})

test('activity sources queue only the contextual prompts that fit', () => {
  const storage = memoryStorage()
  noteTourCompleted('u1', { storage })
  assert.equal(hasPendingPrompt('u1', 'notifications', storage), true)
  assert.equal(hasPendingPrompt('u1', 'health', storage), false)

  noteActivityCompleted('u2', 'meal', { storage })
  assert.equal(hasPendingPrompt('u2', 'notifications', storage), true)
  assert.equal(hasPendingPrompt('u2', 'health', storage), false)

  noteActivityCompleted('u3', 'checkin', { storage })
  noteActivityCompleted('u3', 'workout', { storage })
  assert.equal(hasPendingPrompt('u3', 'notifications', storage), true)
  assert.equal(hasPendingPrompt('u3', 'health', storage), true)

  noteActivityCompleted('u4', 'run', { storage })
  assert.equal(hasPendingPrompt('u4', 'health', storage), true)

  // Pending flags are per-account.
  assert.equal(hasPendingPrompt('u5', 'notifications', storage), false)
})

test('nothing prompts before onboarding, terms, tour and blocking UI are done', () => {
  const storage = memoryStorage()
  noteActivityCompleted('u1', 'checkin', { storage })
  const base = { uid: 'u1', storage, ...ready }

  assert.equal(resolveContextPrompt({ ...base, onboardingComplete: false }), 'none')
  assert.equal(resolveContextPrompt({ ...base, termsAgreed: false }), 'none')
  assert.equal(resolveContextPrompt({ ...base, tourDone: false }), 'none')
  assert.equal(resolveContextPrompt({ ...base, currentPopup: 'checkin' }), 'none')
  assert.equal(resolveContextPrompt({ ...base, manualCheckin: true }), 'none')
  assert.equal(resolveContextPrompt({ ...base, showOnboarding: true }), 'none')
  // Still pending after all the gated calls.
  assert.equal(hasPendingPrompt('u1', 'notifications', storage), true)
})

test('notifications are offered first, then health prompts after related activity', () => {
  const storage = memoryStorage()
  noteActivityCompleted('u1', 'checkin', { storage })
  const base = { uid: 'u1', storage, ...ready }

  assert.equal(resolveContextPrompt(base), 'notifications')

  // Granting/dismissing notification permission clears the pending flag.
  assert.equal(resolveContextPrompt({ ...base, notificationPermission: 'granted' }), 'health')
  assert.equal(hasPendingPrompt('u1', 'notifications', storage), false)
  assert.equal(hasPendingPrompt('u1', 'health', storage), true)

  clearPendingPrompt('u1', 'health', storage)
  noteActivityCompleted('u1', 'checkin', { storage })
  assert.equal(resolveContextPrompt({ ...base, notificationPermission: 'granted', healthPromptSeen: true }), 'none')
  assert.equal(hasPendingPrompt('u1', 'health', storage), false)

  markPromptPending('u1', 'health', storage)
  assert.equal(resolveContextPrompt({ ...base, notificationPermission: 'denied', healthPromptDismissed: true }), 'none')
  assert.equal(hasPendingPrompt('u1', 'health', storage), false)
})

test('health prompt clears when a source is selected or already connected', () => {
  const storage = memoryStorage()
  const base = { uid: 'u1', storage, ...ready, notificationPermission: 'granted' }

  noteActivityCompleted('u1', 'workout', { storage })
  assert.equal(resolveContextPrompt({ ...base, healthSources: ['google'] }), 'none')
  assert.equal(hasPendingPrompt('u1', 'health', storage), false)

  noteActivityCompleted('u1', 'workout', { storage })
  assert.equal(resolveContextPrompt({ ...base, healthConnected: true }), 'none')
  assert.equal(hasPendingPrompt('u1', 'health', storage), false)
})

test('dismissed notifications are not queued again until the next activity', () => {
  const storage = memoryStorage()
  const base = { uid: 'u1', storage, ...ready, notificationDismissed: true }
  noteTourCompleted('u1', { storage })
  assert.equal(resolveContextPrompt(base), 'none')
  assert.equal(hasPendingPrompt('u1', 'notifications', storage), false)
})

test('post-action quiet time and notification snooze are scoped and expire independently', () => {
  const storage = memoryStorage()
  const now = Date.now()
  quietPrompts('a', storage, now)
  snoozeNotifications('a', storage, now)
  assert.equal(promptsPaused('a', storage, now+1000), true)
  assert.equal(promptsPaused('b', storage, now), false)
  assert.equal(promptsPaused('a', storage, now+1800000), false)
  assert.equal(notificationPaused('a', storage, now+1800000), true)
  assert.equal(notificationPaused('b', storage, now), false)
  assert.equal(notificationPaused('a', storage, now+7*86400000), false)
  noteActivityCompleted('b', 'run', { storage })
  assert.equal(promptsPaused('b', storage), true)
})
