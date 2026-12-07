// Workout calorie estimates.
//
// The catalog number (`calories_estimate`) describes a workout at its catalog
// duration. The player, however, can run a shortened version of that plan, so
// calories have to scale with the time actually spent. Using the shortened plan
// as the denominator would hand back the entire catalog estimate for a
// one-minute session — the bug this module fixes.
import { plannedWorkoutSeconds } from './exerciseTiming.js'

const DEFAULT_CALORIES_PER_MINUTE = 7
// Doing a longer version of a workout should burn more, but not turn into an
// unbounded number when a slider is pushed to the top.
const MAX_DURATION_MULTIPLIER = 1.2

// Plausible burn rates in calories per minute for a roughly 75 kg adult. These
// are deliberately broad bands: they keep obviously broken catalog values (for
// example 220 calories for a five-minute core routine) from being shown, while
// leaving normal entries untouched.
const CALORIE_RATE_BY_TYPE = {
  hiit: [7, 14],
  cardio: [5, 12],
  strength: [4, 9],
  core: [4, 8],
  mobility: [2, 5],
  yoga: [2, 5],
  flexibility: [2, 5],
  recovery: [1.5, 4],
  mindfulness: [1, 3],
}

const FALLBACK_RATE = [3, 10]

function rateRange(workout) {
  const type = String(workout?.type || '').toLowerCase()
  const category = String(workout?.category || '').toLowerCase()
  // Core routines are usually stored as type "strength"; their burn rate is
  // closer to a core circuit than a heavy lifting session.
  if (type === 'strength' && category === 'core') return CALORIE_RATE_BY_TYPE.core
  return CALORIE_RATE_BY_TYPE[type] || FALLBACK_RATE
}

/** Seconds the catalog estimate was written for. */
export function workoutReferenceSeconds(workout = {}) {
  const minutes = Number(workout?.duration ?? workout?.estimated_duration)
  if (Number.isFinite(minutes) && minutes > 0) return minutes * 60
  return plannedWorkoutSeconds(workout)
}

/**
 * The catalog estimate, clamped to a realistic range for its type and catalog
 * duration. This is the number shown for the full workout.
 */
export function catalogCalorieEstimate(workout = {}) {
  const reference = workoutReferenceSeconds(workout)
  const minutes = reference / 60
  const raw = Number(workout?.calories_estimate ?? workout?.estimated_calories)
  const [minRate, maxRate] = rateRange(workout)
  const fallback = minutes * DEFAULT_CALORIES_PER_MINUTE
  const base = Number.isFinite(raw) && raw > 0 ? raw : fallback
  if (!minutes) return Math.max(0, Math.round(base))
  return Math.round(Math.min(Math.max(base, minutes * minRate), minutes * maxRate))
}

/**
 * Calories for the time actually spent in the session.
 *
 * A five-minute core workout completed in one minute earns roughly a fifth of
 * its estimate instead of the whole thing.
 */
export function estimateWorkoutCalories(workout, activeSeconds) {
  const seconds = Number(activeSeconds)
  const reference = workoutReferenceSeconds(workout)
  if (!Number.isFinite(seconds) || seconds <= 0 || reference <= 0) return 0
  const base = catalogCalorieEstimate(workout)
  return Math.round(base * Math.min(seconds / reference, MAX_DURATION_MULTIPLIER))
}

/**
 * Sanity cap for a value read back from a saved log. Older entries were written
 * before calories scaled with time, so a one-minute core session could store
 * 208 calories. This only lowers values that exceed the top of the plausible
 * band for a known workout type; unknown/imported types keep their value.
 */
export function capLoggedCalories(calories, durationSeconds, workout = {}) {
  const value = Number(calories)
  const seconds = Number(durationSeconds)
  if (!Number.isFinite(value) || value <= 0) return Math.max(0, Number.isFinite(value) ? value : 0)
  if (!Number.isFinite(seconds) || seconds <= 0) return Math.max(0, value)
  const type = String(workout?.type || workout?.workout_type || '').toLowerCase()
  if (!CALORIE_RATE_BY_TYPE[type]) return Math.max(0, value)
  const [, maxRate] = rateRange({
    type,
    category: workout?.category || workout?.workout_category,
  })
  return Math.max(0, Math.min(value, Math.round((seconds / 60) * maxRate)))
}
