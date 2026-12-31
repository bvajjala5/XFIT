// One place that decides how long an exercise takes, shared by the player, the plan and the workout templates.
import { MODE_REPS, parseQuantity } from './workoutTracking.js'

// A workout player should not let every exercise be whittled down to a few
// seconds. Thirty seconds is short enough for intervals and long enough that a
// multi-move session still resembles a workout.
export const MIN_EXERCISE_SECONDS = 30
export const MAX_EXERCISE_SECONDS = 600

export const firstNumber = (v) => { const m = String(v ?? '').match(/\d+(\.\d+)?/); return m ? Number(m[0]) : null }

/** Accepts library exercises ({duration, reps, sets}) and builder exercises ({duration_seconds, reps:"8-12", rest_seconds}). */
export function normalizeExercise(ex = {}) {
  const sets = Math.max(1, Number(ex.sets) || 1)
  const reps = firstNumber(ex.reps)
  const explicit = Number(ex.duration ?? ex.duration_seconds) || 0
  // Older split templates saved a total including rests in the per-set field.
  // Match both the generated instruction and the exact old formula so custom
  // timers and explicit slider overrides still win.
  const rest = Number(ex.rest_seconds)
  if (sets > 1 && rest >= 0) {
    const hold = /^3 holds of (\d+) seconds\.$/.exec(ex.instructions || '')
    const seconds = hold && sets === 3 ? Number(hold[1])
      : ex.instructions === `Rest ${rest}s between sets.` && reps ? reps * 3 : 0
    if (seconds && explicit === sets * seconds + (sets - 1) * rest) {
      return { ...ex, sets, duration: Math.max(MIN_EXERCISE_SECONDS, seconds) }
    }
  }
  const duration = explicit || (ex.sets ? (reps || 10) * 3 : 30)
  return { ...ex, sets, duration }
}

export const totalSeconds = (exercises = []) => plannedWorkoutSeconds({ exercises })
export const totalMinutes = (exercises = []) => Math.max(1, Math.round(totalSeconds(exercises) / 60))

const positiveNumber = (value) => {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? n : null
}

/**
 * Slider overrides arrive as an array from a share/deep link, but the detail
 * page stores them as { exerciseIndex: seconds }. Preserve indices so editing
 * one exercise never shifts every later timer onto the wrong movement.
 */
export function normalizeDurationOverrides(value) {
  const positive = (v) => positiveNumber(v) ?? undefined
  let entries
  if (Array.isArray(value)) {
    entries = value.map((v, i) => [i, positive(v)])
  } else if (value && typeof value === 'object') {
    entries = Object.entries(value)
      .map(([key, v]) => [Number(key), positive(v)])
      .filter(([key]) => Number.isInteger(key) && key >= 0)
  } else {
    return null
  }
  const valid = entries.filter(([, v]) => v !== undefined)
  if (!valid.length) return null
  const result = Array(Math.max(...valid.map(([key]) => key)) + 1)
  valid.forEach(([key, v]) => { result[key] = v })
  return result
}

/**
 * One source of truth for the minutes a workout will actually take.
 *
 * The player runs the exercise list, so cards, the detail page and the start
 * button must use that same list rather than a stale workout-level `duration`
 * field. Explicit per-exercise slider values win; a saved total is next; then
 * the exercise sum; the catalog value is only a last resort.
 */
export function plannedWorkoutTiming(workout = {}, { prep = {}, durationOverrides = prep.durations, totalOverride = null } = {}) {
  const exercises = Array.isArray(workout.exercises) ? workout.exercises : []
  const hasOverrides = Array.isArray(durationOverrides) && durationOverrides.some((value) => positiveNumber(value))

  const savedTotal = positiveNumber(totalOverride)
  if (savedTotal && !hasOverrides) return { seconds: savedTotal * 60 }

  // Match the setup screen. Duration is the timer for one set.
  if (exercises.length) {
    const repsMode = prep.mode === MODE_REPS
    let restSeconds = 0
    const seconds = exercises.reduce((sum, ex, i) => {
      const sets = Math.min(20, Math.max(1, Math.round(Number(prep.sets?.[i] ?? ex.sets) || 1)))
      const rest = Math.min(300, Math.max(0, Math.round(Number(prep.rests?.[i] ?? ex.rest_seconds ?? (repsMode ? 15 : 30)) || 0)))
      restSeconds += (sets - 1) * rest
      if (repsMode) {
        const reps = Math.min(999, Math.max(1, Math.round(firstNumber(prep.reps?.[i] ?? ex.reps) || 10)))
        return sum + estimatedRepsSeconds({ sets }, reps, rest)
      }
      const raw = positiveNumber(durationOverrides?.[i]) ?? normalizeExercise(ex).duration
      const duration = Math.min(MAX_EXERCISE_SECONDS, Math.max(MIN_EXERCISE_SECONDS, Math.round(raw)))
      return sum + sets * duration + (sets - 1) * rest
    }, 0)
    return { seconds, restSeconds }
  }

  return { seconds: positiveNumber(workout.duration ?? workout.estimated_duration) || 0 }
}

export function plannedWorkoutSeconds(workout, options) {
  return plannedWorkoutTiming(workout, options).seconds
}

export const plannedWorkoutMinutes = (workout = {}, options = {}) =>
  Math.round(plannedWorkoutSeconds(workout, options) / 60)

/** Rough duration for a reps-first set: lifting time plus the short breaks. */
export function estimatedRepsSeconds(ex = {}, reps, restSeconds = 15) {
  const sets = Math.max(1, Number(ex.sets) || 1)
  const count = Math.max(1, Math.round(Number(firstNumber(reps)) || 10))
  const rest = Math.max(0, Math.round(Number(restSeconds ?? ex.rest_seconds) || 0))
  return sets * count * 3 + Math.max(0, sets - 1) * rest
}

// Completed sets retain their original targets when later sets switch modes.
export function sessionTargetSeconds(exercises) {
  return exercises.reduce((sum, ex) => {
    const work = ex.sets.reduce((seconds, record) => {
      const { mode, target } = record ?? ex
      return seconds + (mode === MODE_REPS ? estimatedRepsSeconds({}, target) : target)
    }, 0)
    return sum + work + (ex.setCount - 1) * ex.restSeconds
  }, 0)
}

/** "3 sets of 10 reps", "12 reps", "45 seconds" */
export function amountLabel(ex = {}, { short = false } = {}) {
  const sets = Number(ex.sets) || 1
  const hasReps = ex.reps != null && ex.reps !== ''
  if (hasReps) {
    const r = String(ex.reps)
    if (sets > 1) return short ? `${sets} × ${r}` : `${sets} sets of ${r} reps`
    return `${r} reps`
  }
  return `${normalizeExercise(ex).duration} seconds`
}

/**
 * Turn a typed quick-input value into the number of seconds that should be
 * visible on the timer. `0:45` means "show 0:45 left", never "subtract 45
 * seconds from a minute". Values are clamped to the exercise's own target so
 * the display can never exceed the exercise duration.
 */
export function secondsLeftFromInput(raw, targetSeconds, fallbackSeconds = 0) {
  const target = Math.max(0, Math.round(Number(targetSeconds) || 0))
  const fallback = Math.min(target, Math.max(0, Math.round(Number(fallbackSeconds) || 0)))
  const typed = parseQuantity(raw, fallback)
  if (!Number.isFinite(typed)) return fallback
  return Math.min(target, Math.max(0, Math.round(typed)))
}

/**
 * Map a typed "time left" value to elapsed seconds for the player. The elapsed
 * value must be clamped between zero and the exercise target — clamping it to
 * `[target, target]` would make every input look finished and auto-advance.
 */
export function elapsedFromTimeLeftInput(raw, targetSeconds, currentElapsedSeconds = 0) {
  const target = Math.max(0, Math.round(Number(targetSeconds) || 0))
  const current = Math.min(target, Math.max(0, Math.round(Number(currentElapsedSeconds) || 0)))
  const left = secondsLeftFromInput(raw, target, target - current)
  return Math.min(target, Math.max(0, target - left))
}
