// Badge definitions and per-account unlock persistence.
// Kept free of React/browser imports so the logic can be tested with Node.

export const LEGACY_BADGES_KEY = 'xfit_unlocked_badges'

function completionHour(log) {
  if (!log?.completedAt) return NaN
  return new Date(log.completedAt.toDate?.() || log.completedAt).getHours()
}

const counts = { first_workout: 1, ten_workouts: 10, fifty_workouts: 50, hundred_workouts: 100 }
const streaks = { streak_7: 7, streak_30: 30 }

export function badgeProgress(id, workouts, streak) {
  if (counts[id]) return { current: workouts, target: counts[id], unit: 'workouts' }
  if (streaks[id]) return { current: streak, target: streaks[id], unit: 'days' }
  return null
}

export const BADGE_DEFS = [
  {
    id: 'first_workout',
    label: 'First Step',
    icon: 'Dumbbell',
    desc: 'Complete your first workout',
    check: ({ logs = [] }) => logs.length >= 1,
  },
  {
    id: 'streak_7',
    label: '7-Day Streak',
    icon: 'Flame',
    desc: 'Work out 7 days in a row',
    check: ({ streak = 0 }) => streak >= 7,
  },
  {
    id: 'streak_30',
    label: '30-Day Streak',
    icon: 'Zap',
    desc: 'Work out 30 days in a row',
    check: ({ streak = 0 }) => streak >= 30,
  },
  {
    id: 'ten_workouts',
    label: 'Getting Serious',
    icon: 'Activity',
    desc: 'Log 10 total workouts',
    check: ({ logs = [] }) => logs.length >= 10,
  },
  {
    id: 'fifty_workouts',
    label: 'Half Century',
    icon: 'Medal',
    desc: 'Log 50 total workouts',
    check: ({ logs = [] }) => logs.length >= 50,
  },
  {
    id: 'hundred_workouts',
    label: 'Centurion',
    icon: 'Trophy',
    desc: 'Log 100 total workouts',
    check: ({ logs = [] }) => logs.length >= 100,
  },
  {
    id: 'first_run',
    label: 'Road Runner',
    icon: 'Footprints',
    desc: 'Complete your first run',
    check: ({ logs = [] }) => logs.some((log) => log?.type === 'run' || log?.workout_type === 'run'),
  },
  {
    id: 'first_custom',
    label: 'Builder',
    icon: 'Wrench',
    desc: 'Complete a custom-built workout',
    check: ({ logs = [] }) => logs.some((log) => log?.is_custom || log?.workout_category === 'custom'),
  },
  {
    id: 'night_owl',
    label: 'Night Owl',
    icon: 'Moon',
    desc: 'Work out after 10 PM',
    check: ({ logs = [] }) => logs.some((log) => {
      const h = completionHour(log)
      return h >= 22
    }),
  },
  {
    id: 'early_bird',
    label: 'Early Bird',
    icon: 'Sunrise',
    desc: 'Work out before 7 AM',
    check: ({ logs = [] }) => logs.some((log) => {
      const h = completionHour(log)
      return h >= 1 && h < 7
    }),
  },
]

export function getBadgeDef(id) {
  return BADGE_DEFS.find((badge) => badge.id === id) || null
}

export function badgesStorageKey(uid) {
  return uid ? `${LEGACY_BADGES_KEY}:${uid}` : LEGACY_BADGES_KEY
}

function resolveStorage(storage) {
  if (storage) return storage
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null
  } catch {
    return null
  }
}

function parseIds(raw, validIds = null) {
  try {
    const parsed = JSON.parse(raw || '[]')
    if (!Array.isArray(parsed)) return new Set()
    const ids = parsed.filter((id) => typeof id === 'string')
    return new Set(validIds ? ids.filter((id) => validIds.has(id)) : ids)
  } catch {
    return new Set()
  }
}

export function readUnlockedBadges(uid, storage) {
  const store = resolveStorage(storage)
  const key = badgesStorageKey(uid)
  const validIds = new Set(BADGE_DEFS.map((badge) => badge.id))
  let raw = null
  try { raw = store?.getItem(key) ?? null } catch { raw = null }

  // Older builds stored a single device-global list. Move it into this account
  // once, then remove it so another account on the same device is isolated.
  if (raw == null && uid) {
    try {
      const legacy = store?.getItem(LEGACY_BADGES_KEY)
      if (legacy != null) {
        raw = legacy
        store.setItem(key, legacy)
        if (typeof store.removeItem === 'function') store.removeItem(LEGACY_BADGES_KEY)
      }
    } catch { /* fall through to an empty baseline */ }
  }
  return parseIds(raw, validIds)
}

export function writeUnlockedBadges(uid, ids, storage) {
  const store = resolveStorage(storage)
  if (!store) return false
  try {
    store.setItem(badgesStorageKey(uid), JSON.stringify([...ids]))
    return true
  } catch {
    return false
  }
}

export function evaluateUnlockedBadges({ logs = [], streak = 0 } = {}) {
  return BADGE_DEFS.filter((badge) => badge.check({ logs, streak }))
}

/** Returns only badges newly earned since the last evaluation, persisting the rest. */
export function findNewBadges({ uid, logs = [], streak = 0, storage } = {}) {
  const store = resolveStorage(storage)
  const seen = readUnlockedBadges(uid, store)
  const unlocked = evaluateUnlockedBadges({ logs, streak })
  const fresh = unlocked.filter((badge) => !seen.has(badge.id))
  if (fresh.length && store) {
    const next = new Set(seen)
    fresh.forEach((badge) => next.add(badge.id))
    writeUnlockedBadges(uid, next, store)
  }
  return fresh
}
