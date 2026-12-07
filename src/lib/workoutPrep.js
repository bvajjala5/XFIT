// Shared pre-workout settings: the detail page writes them, the player reads
// them. Pure module so `node --test` can exercise it without a browser.
import {
  normalizeExercise, normalizeDurationOverrides, firstNumber,
  MIN_EXERCISE_SECONDS, MAX_EXERCISE_SECONDS,
} from './exerciseTiming.js'
import {
  DEFAULT_REPS, MODE_REPS, detectMode, normalizeMode,
} from './workoutTracking.js'

const positiveInt = (value) => {
  const n = Math.round(Number(value))
  return Number.isFinite(n) && n > 0 ? Math.min(999, n) : null
}

/** Slider values arrive as an array in URLs and as `{index: reps}` in storage. */
export function normalizeRepsOverrides(value) {
  let entries
  if (Array.isArray(value)) {
    entries = value.map((v, i) => [i, positiveInt(v)])
  } else if (value && typeof value === 'object') {
    entries = Object.entries(value)
      .map(([key, v]) => [Number(key), positiveInt(v)])
      .filter(([key]) => Number.isInteger(key) && key >= 0)
  } else {
    return null
  }
  const valid = entries.filter(([, v]) => v !== null)
  if (!valid.length) return null
  const result = Array(Math.max(...valid.map(([key]) => key)) + 1)
  valid.forEach(([key, v]) => { result[key] = v })
  return result
}

export function normalizePrepMode(value) {
  return normalizeMode(value)
}

export function parsePrepJson(value) {
  if (typeof value !== 'string' || !value) return null
  try {
    const parsed = JSON.parse(value)
    return parsed && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

/**
 * Turn a saved/URL prep choice into the exercise list the player actually runs.
 * A reps choice applies to every exercise; the time sliders stay available as
 * the saved duration for when the person switches back.
 */
export function prepareWorkoutExercises(exercises = [], prep = {}) {
  const list = Array.isArray(exercises) ? exercises : []
  const modeOverride = normalizePrepMode(prep.mode)
  const reps = normalizeRepsOverrides(prep.reps)
  const durations = normalizeDurationOverrides(prep.durations)

  return list.map((raw, i) => {
    const mode = modeOverride || detectMode(raw)
    const normalized = normalizeExercise(raw)
    // The player and the prep sliders share one floor so an old deep link or a
    // saved 15-second override cannot bypass the minimum.
    const requested = durations?.[i] ?? normalized.duration
    const duration = Math.min(
      MAX_EXERCISE_SECONDS,
      Math.max(MIN_EXERCISE_SECONDS, Math.round(Number(requested) || MIN_EXERCISE_SECONDS)),
    )

    if (mode === MODE_REPS) {
      return {
        ...normalized,
        mode,
        reps: reps?.[i] ?? firstNumber(raw.reps) ?? DEFAULT_REPS,
        duration,
        // Rep sets use the short, consistent break the player promises.
        rest_seconds: 15,
      }
    }
    return { ...normalized, mode, duration, reps: reps?.[i] ?? normalized.reps }
  })
}

/** Query string used by every start link so the player honors the prep page. */
export function buildPrepQuery({ mode, durations, reps } = {}) {
  const params = new URLSearchParams()
  if (Array.isArray(durations) && durations.length) {
    params.set('durations', JSON.stringify(durations))
  }
  if (normalizePrepMode(mode)) {
    // Send `time` explicitly too, so a saved reps choice cannot leak back in.
    params.set('mode', mode)
    if (mode === MODE_REPS && Array.isArray(reps) && reps.length) {
      params.set('reps', JSON.stringify(reps))
    }
  }
  const query = params.toString()
  return query ? `?${query}` : ''
}
