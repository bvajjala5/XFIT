import { db } from './firestore'
import { doc, setDoc, Timestamp } from 'firebase/firestore/lite'
import { track } from './usageAnalytics'
import { coerceDate, isValidCompletedWorkout } from './workoutLogs'
import { localDateStr } from './utils'
import { awardAfterWrite, checkProgressAwards } from './socialAward'

// Firestore's lite SDK does not keep an offline write queue, so completed
// sessions get a durable local entry first. Writes use a client-generated id,
// which makes retries idempotent: syncing an entry twice overwrites the same
// document instead of creating a duplicate.
const QUEUE_KEY = 'xfit_pending_workout_logs_v1'
const WRITE_TIMEOUT_MS = 8_000
export const WORKOUT_LOGS_CHANGED = 'xfit:workout-logs-changed'

function storage() {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null
  }
}

function notifyChanged() {
  try {
    window.dispatchEvent(new CustomEvent(WORKOUT_LOGS_CHANGED))
  } catch {
    // The event is only a UI hint; queueing still works without it.
  }
}

function readQueue() {
  const store = storage()
  if (!store) return []
  try {
    const raw = store.getItem(QUEUE_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function writeQueue(queue) {
  const store = storage()
  if (!store) return false
  try {
    store.setItem(QUEUE_KEY, JSON.stringify(queue))
    return true
  } catch (error) {
    console.warn('Could not store a pending workout log:', error)
    return false
  }
}

function makeId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID()
  return `local-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

function makeEntry(uid, log, mirror) {
  const { id: _ignored, pending: _pending, ...data } = log || {}
  // Stamp the device's local day on the session. The worker files counted
  // sessions by this key, so an evening workout in UTC+X is not attributed to
  // the next UTC day when the award is checked later.
  const completed = coerceDate(data.completedAt || data.createdAt) || new Date()
  return {
    id: log?.id || makeId(),
    uid,
    queuedAt: new Date().toISOString(),
    log: { ...data, local_date: localDateStr(completed) },
    ...(mirror ? { mirror } : {}),
  }
}

function firestoreData(data, fallbackDate) {
  const next = { ...data }
  if ('completedAt' in next) {
    next.completedAt = Timestamp.fromDate(coerceDate(next.completedAt) || fallbackDate)
  }
  return next
}

function writeEntry(entry) {
  const when = coerceDate(entry.log?.completedAt || entry.log?.createdAt || entry.queuedAt) || new Date()
  const writes = [setDoc(
    doc(db, 'users', entry.uid, 'workouts', entry.id),
    firestoreData(entry.log, when),
  )]
  // Runs keep a second `runs` mirror for export/run history. Writing it here
  // means queued/offline runs are mirrored too, with the same stable id/date.
  if (entry.mirror?.collection && entry.mirror.id) {
    writes.push(setDoc(
      doc(db, 'users', entry.uid, entry.mirror.collection, entry.mirror.id),
      firestoreData(entry.mirror.data || {}, when),
    ))
  }
  return Promise.all(writes).then(() => {
    // Server XP accrual is a separate idempotent endpoint call; the
    // Worker re-reads this log doc before awarding anything.
    void awardAfterWrite({ kind: 'workout', logId: entry.id }, entry.uid);
    checkProgressAwards(entry.uid, entry.log.local_date || localDateStr(when), 'workout')
  })
}

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Firestore write timed out')), ms)
    promise.then(
      (value) => { clearTimeout(timer); resolve(value) },
      (error) => { clearTimeout(timer); reject(error) },
    )
  })
}

function enqueue(entry) {
  const queue = readQueue().filter((item) => item.id !== entry.id)
  queue.push(entry)
  if (!writeQueue(queue)) return false
  notifyChanged()
  return true
}

/** Pending logs for this user, oldest first. Used to show the session immediately. */
export function getPendingWorkoutLogs(uid) {
  if (!uid) return []
  return readQueue().filter((entry) => entry.uid === uid)
}

/**
 * Save a finished workout. If the network is down (or the write fails/times
 * out), the session is queued locally instead of being lost.
 * Returns `{ queued: true }` when it is waiting for a connection.
 */
export async function saveWorkoutLog(uid, log, { mirror } = {}) {
  if (!uid) throw new Error('A signed-in user is required to save a workout')
  if (!isValidCompletedWorkout(log)) throw new Error('Workout is too short to log')
  const entry = makeEntry(uid, log, mirror)

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    if (!enqueue(entry)) throw new Error('Could not store this workout on the device')
    track('workout_log_queued')
    return { queued: true, id: entry.id }
  }

  try {
    await withTimeout(writeEntry(entry), WRITE_TIMEOUT_MS)
    notifyChanged()
    return { queued: false, id: entry.id }
  } catch (error) {
    console.warn('Workout log write failed; keeping it on this device.', error)
    track('firestore_write_failed', { collection: 'workouts' })
    if (!enqueue(entry)) throw new Error('Could not store this workout on the device')
    track('workout_log_queued')
    return { queued: true, id: entry.id }
  }
}

/** Write queued sessions to Firestore, stopping at the first network failure. */
export async function flushWorkoutLogQueue(uid) {
  if (!uid) return 0
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 0

  const pending = getPendingWorkoutLogs(uid)
  const invalidIds = new Set(pending.filter((entry) => !isValidCompletedWorkout(entry.log)).map((entry) => entry.id))
  if (invalidIds.size) {
    writeQueue(readQueue().filter((item) => !invalidIds.has(item.id)))
  }
  let synced = 0

  for (const entry of pending) {
    if (invalidIds.has(entry.id)) continue
    try {
      await withTimeout(writeEntry(entry), WRITE_TIMEOUT_MS)
      const remaining = readQueue().filter((item) => !(item.id === entry.id && item.queuedAt === entry.queuedAt))
      writeQueue(remaining)
      synced += 1
    } catch (error) {
      console.warn('Workout log sync paused; will retry when online.', error)
      track('firestore_write_failed', { collection: 'workouts' })
      break
    }
  }

  if (synced > 0) notifyChanged()
  return synced
}
