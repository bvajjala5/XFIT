import { localDateStr } from './utils.js'

export const EXTERNAL_WORKOUT_MIN_SECONDS = 10 * 60
export const EXTERNAL_WORKOUT_MIN_KCAL = 50

const PASSIVE_TYPES = new Set([
  'mindAndBody', 'mindfulness', 'meditation', 'cooldown', 'preparationAndRecovery',
  'breathwork', 'other',
])

const TYPE_MAP = {
  traditionalStrengthTraining: 'strength',
  functionalStrengthTraining: 'strength',
  crossTraining: 'strength',
  coreTraining: 'strength',
  highIntensityIntervalTraining: 'hiit',
  running: 'cardio',
  walking: 'cardio',
  cycling: 'cardio',
  swimming: 'cardio',
  rowing: 'cardio',
  elliptical: 'cardio',
  stairClimbing: 'cardio',
  hiking: 'cardio',
  dance: 'cardio',
  kickboxing: 'hiit',
  martialArts: 'hiit',
  jumpRope: 'hiit',
  yoga: 'yoga',
  flexibility: 'mobility',
  pilates: 'mobility',
  barre: 'mobility',
  taiChi: 'mobility',
  wheelchairRunPace: 'cardio',
  wheelchairWalkPace: 'cardio',
  handCycling: 'cardio',
}

export function mapExternalWorkoutType(rawType = '') {
  const key = String(rawType || '').trim()
  if (!key) return 'cardio'
  return TYPE_MAP[key] || 'cardio'
}

export function isPassiveWorkoutType(rawType = '') {
  return PASSIVE_TYPES.has(String(rawType || '').trim())
}

export function normalizeExternalWorkout(raw = {}, source = 'health') {
  const startMs = Date.parse(raw.startDate || raw.startTime || raw.start || '')
  const endMs = Date.parse(raw.endDate || raw.endTime || raw.end || '')
  const startAt = Number.isFinite(startMs) ? new Date(startMs).toISOString() : null
  const endAt = Number.isFinite(endMs) ? new Date(endMs).toISOString() : null
  const durationSeconds = Math.max(0, Math.round(Number(raw.duration) || (Number.isFinite(startMs) && Number.isFinite(endMs) ? (endMs - startMs) / 1000 : 0)))
  const activeCalories = Math.max(0, Math.round(Number(raw.calories ?? raw.activeCalories ?? raw.totalCalories ?? 0) || 0))
  const distanceMeters = Math.max(0, Number(raw.distance ?? raw.totalDistance ?? 0) || 0)
  const type = String(raw.workoutType || raw.type || raw.activityType || 'other')
  const sourceName = String(raw.sourceName || raw.source || source || '').trim()
  const sourceBundleId = String(raw.sourceBundleId || raw.bundleId || '').trim()
  const sourceWorkoutId = String(raw.id || raw.uuid || raw.sourceWorkoutId || '').trim()
    || `${source}:${type}:${startAt || ''}:${endAt || ''}:${durationSeconds}`
  return {
    sourceWorkoutId,
    source,
    sourceName,
    sourceBundleId,
    workoutType: type,
    mappedType: mapExternalWorkoutType(type),
    startAt,
    endAt,
    date: startAt ? localDateStr(new Date(startAt)) : null,
    durationSeconds,
    activeCalories,
    distanceMeters,
    heartRateAvg: Number(raw.heartRateAvg || raw.averageHeartRate || 0) || null,
    heartRateMax: Number(raw.heartRateMax || raw.maxHeartRate || 0) || null,
    manualEntry: raw.manualEntry === true || /manual/i.test(sourceName) && !/watch|garmin|whoop|fitbit|polar|oura/i.test(sourceName),
  }
}

function overlaps(aStart, aEnd, bStart, bEnd) {
  const start = Math.max(aStart, bStart)
  const end = Math.min(aEnd, bEnd)
  return Math.max(0, end - start)
}

export function classifyExternalWorkout(workout, { nativeLogs = [] } = {}) {
  const startMs = Date.parse(workout.startAt || '')
  const endMs = Date.parse(workout.endAt || '')
  const hasWindow = Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs
  const duration = Number(workout.durationSeconds) || 0
  const kcal = Number(workout.activeCalories) || 0
  const distance = Number(workout.distanceMeters) || 0
  const hr = Number(workout.heartRateAvg) || Number(workout.heartRateMax) || 0
  const type = String(workout.workoutType || '')

  // Dedup against native Uttar logs.
  if (hasWindow) {
    for (const log of nativeLogs) {
      const nStart = log?.completedAt?.toDate ? log.completedAt.toDate().getTime()
        : Date.parse(log?.startedAt || log?.completedAt || '')
      const nDur = Math.max(0, Number(log?.duration_seconds) || 0) * 1000
      const nEnd = Number.isFinite(nStart) ? nStart + nDur : NaN
      if (!Number.isFinite(nStart) || !Number.isFinite(nEnd) || nEnd <= nStart) continue
      const overlapMs = overlaps(startMs, endMs, nStart, nEnd)
      const base = Math.min(endMs - startMs, nEnd - nStart)
      if (base > 0 && overlapMs / base > 0.5) {
        return { status: 'ignored', reason: 'duplicate_native', overlapWithLogId: log.id || null }
      }
    }
  }

  if (workout.manualEntry) {
    return { status: 'ignored', reason: 'manual_entry' }
  }
  if (isPassiveWorkoutType(type)) {
    return { status: 'ignored', reason: 'passive_activity' }
  }
  if (duration < EXTERNAL_WORKOUT_MIN_SECONDS) {
    return { status: 'light_activity', reason: 'under_10_min' }
  }
  // Intensity guard for suspicious sessions.
  const hasIntensitySignal = kcal >= EXTERNAL_WORKOUT_MIN_KCAL || distance >= 500 || hr > 0
  if (!hasIntensitySignal && !/(strength|hiit|run|cycling|swim|row|cross|functional)/i.test(type)) {
    return { status: 'light_activity', reason: 'low_signal' }
  }
  return { status: 'counted', reason: null }
}

export function buildExternalWorkoutDoc(raw, source, nativeLogs = []) {
  const normalized = normalizeExternalWorkout(raw, source)
  const decision = classifyExternalWorkout(normalized, { nativeLogs })
  return {
    ...normalized,
    status: decision.status,
    reason: decision.reason,
    overlapWithLogId: decision.overlapWithLogId || null,
  }
}
