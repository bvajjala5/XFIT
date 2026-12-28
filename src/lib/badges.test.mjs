import test from 'node:test'
import assert from 'node:assert/strict'
import {
  BADGE_DEFS,
  badgeProgress,
  LEGACY_BADGES_KEY,
  badgesStorageKey,
  evaluateUnlockedBadges,
  findNewBadges,
  readUnlockedBadges,
  writeUnlockedBadges,
} from './badges.js'

function memoryStorage(seed = {}) {
  const map = new Map(Object.entries(seed))
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)) },
    removeItem: (key) => { map.delete(key) },
  }
}

test('badge unlocks are stored per account', () => {
  const storage = memoryStorage()
  const first = findNewBadges({ uid: 'alice', logs: [{ id: 'w1' }], streak: 0, storage })
  assert.deepEqual(first.map((badge) => badge.id), ['first_workout'])
  assert.equal(storage.getItem(badgesStorageKey('alice')), '["first_workout"]')

  // Same account does not re-earn the same badge.
  assert.deepEqual(findNewBadges({ uid: 'alice', logs: [{ id: 'w1' }], streak: 0, storage }), [])

  // A second account on the same device starts fresh and stays isolated.
  assert.equal(readUnlockedBadges('bob', storage).size, 0)
  const second = findNewBadges({ uid: 'bob', logs: [{ id: 'w2' }], streak: 0, storage })
  assert.deepEqual(second.map((badge) => badge.id), ['first_workout'])
  assert.deepEqual([...readUnlockedBadges('alice', storage)], ['first_workout'])
})

test('legacy device-global badge list migrates once to the current account', () => {
  const storage = memoryStorage({ [LEGACY_BADGES_KEY]: '["first_workout","streak_7"]' })
  const migrated = readUnlockedBadges('alice', storage)
  assert.deepEqual([...migrated].sort(), ['first_workout', 'streak_7'])
  assert.equal(storage.getItem(LEGACY_BADGES_KEY), null)
  assert.deepEqual(
    JSON.parse(storage.getItem(badgesStorageKey('alice'))).sort(),
    ['first_workout', 'streak_7'],
  )
  // Migrated badges are not awarded again, and another account gets none.
  assert.deepEqual(findNewBadges({ uid: 'alice', logs: [{ id: 'w1' }], streak: 7, storage }), [])
  assert.equal(readUnlockedBadges('bob', storage).size, 0)
})

test('evaluation covers workout counts, streaks, runs, custom and time-of-day badges', () => {
  const logs = [
    { id: 'w1', workout_type: 'run', workout_category: 'custom', completedAt: new Date(2026, 0, 1, 23, 0).toISOString() },
    { id: 'w2', completedAt: new Date(2026, 0, 2, 6, 0).toISOString() },
  ]
  const ids = evaluateUnlockedBadges({ logs, streak: 7 }).map((badge) => badge.id)
  for (const expected of ['first_workout', 'streak_7', 'first_run', 'first_custom', 'night_owl', 'early_bird']) {
    assert.ok(ids.includes(expected), `expected ${expected}`)
  }
  assert.ok(!ids.includes('streak_30'))
  assert.ok(!ids.includes('ten_workouts'))
  assert.equal(BADGE_DEFS.length, 10)
})

test('writeUnlockedBadges persists ids and ignores corrupt stored JSON', () => {
  const storage = memoryStorage({ [badgesStorageKey('u1')]: '{bad' })
  assert.equal(readUnlockedBadges('u1', storage).size, 0)
  assert.equal(writeUnlockedBadges('u1', new Set(['first_run']), storage), true)
  assert.deepEqual([...readUnlockedBadges('u1', storage)], ['first_run'])
})

test('badge detail distinguishes workout totals, streaks, and one-time actions', () => {
  assert.deepEqual(badgeProgress('ten_workouts', 6, 2), { current: 6, target: 10, unit: 'workouts' })
  assert.deepEqual(badgeProgress('streak_7', 6, 2), { current: 2, target: 7, unit: 'days' })
  assert.equal(badgeProgress('first_run', 6, 2), null)
  assert.deepEqual(evaluateUnlockedBadges({ logs: [{}] }).map(b => b.id), ['first_workout'])
})
