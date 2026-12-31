// Shared pre-workout settings: the detail page writes them, the player reads
// them. Pure module so `node --test` can exercise it without a browser.
import {
  normalizeExercise, normalizeDurationOverrides, firstNumber, plannedWorkoutTiming,
  MIN_EXERCISE_SECONDS, MAX_EXERCISE_SECONDS,
} from './exerciseTiming.js'
import {
  DEFAULT_REPS, MODE_REPS, detectMode, normalizeMode,
} from './workoutTracking.js'

const positiveInt = (value) => {
  const n = Math.round(Number(value))
  return Number.isFinite(n) && n > 0 ? Math.min(999, n) : null
}

const nonNegativeInt = (value, max = 600) => {
  const n = Math.round(Number(value))
  return Number.isFinite(n) && n >= 0 ? Math.min(max, n) : null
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

/** Sets per exercise (1..20). */
export function normalizeSetsOverrides(value) {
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
  const valid = entries
    .filter(([, v]) => v !== null)
    .map(([key, v]) => [key, Math.min(20, v)])
  if (!valid.length) return null
  const result = Array(Math.max(...valid.map(([key]) => key)) + 1)
  valid.forEach(([key, v]) => { result[key] = v })
  return result
}

/** Rest seconds between sets (0..600). */
export function normalizeRestOverrides(value) {
  let entries
  if (Array.isArray(value)) {
    entries = value.map((v, i) => [i, nonNegativeInt(v)])
  } else if (value && typeof value === 'object') {
    entries = Object.entries(value)
      .map(([key, v]) => [Number(key), nonNegativeInt(v)])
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

// Prefer the actual saved settings to totals cached by older versions.
// An unsaved AI draft has no id and must never pick up another workout's edits.
export function previewTiming(workout, prefs, id = workout.id) {
  if (!id || !prefs) return plannedWorkoutTiming(workout)
  const mode = normalizePrepMode(prefs.getItem(`xfit_prep_mode_${id}`))
  if (!workout.exercises?.length) {
    return plannedWorkoutTiming(workout, { totalOverride: prefs.getItem(`xfit_total_duration_${id}`) })
  }
  if (!mode && !prefs.getItem(`xfit_total_duration_${id}`)) return plannedWorkoutTiming(workout)
  const read = key => parsePrepJson(prefs.getItem(`xfit_${key}_${id}`))
  return plannedWorkoutTiming(workout, { prep: {
    mode,
    durations: read('durations'),
    sets: read('sets'),
    rests: read('rests'),
    reps: read('reps'),
  } })
}

export function previewSeconds(workout, prefs, id) {
  return previewTiming(workout, prefs, id).seconds
}

export function previewMinutes(workout, prefs, id) {
  return Math.max(1, Math.round(previewSeconds(workout, prefs, id) / 60))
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
  const sets = normalizeSetsOverrides(prep.sets)
  const rests = normalizeRestOverrides(prep.rests)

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
    const setCount = sets?.[i] ?? Math.max(1, Number(raw.sets) || 1)
    const restSeconds = rests?.[i] ?? Math.max(0, Math.round(Number(raw.rest_seconds ?? (mode === MODE_REPS ? 15 : 30)) || 0))

    if (mode === MODE_REPS) {
      return {
        ...normalized,
        mode,
        reps: reps?.[i] ?? firstNumber(raw.reps) ?? DEFAULT_REPS,
        sets: setCount,
        duration,
        rest_seconds: restSeconds,
      }
    }
    return { ...normalized, mode, duration, sets: setCount, rest_seconds: restSeconds, reps: reps?.[i] ?? normalized.reps }
  })
}

/** Query string used by every start link so the player honors the prep page. */
export function buildPrepQuery({ mode, durations, reps, sets, rests } = {}) {
  const params = new URLSearchParams()
  if (Array.isArray(durations) && durations.length) {
    params.set('durations', JSON.stringify(durations))
  }
  if (Array.isArray(sets) && sets.some((v) => v != null)) {
    params.set('sets', JSON.stringify(sets))
  }
  if (Array.isArray(rests) && rests.some((v) => v != null)) {
    params.set('rests', JSON.stringify(rests))
  }
  if (normalizePrepMode(mode)) {
    // Send `time` explicitly too, so a saved reps choice cannot leak back in.
    params.set('mode', mode)
    if (Array.isArray(reps) && reps.length) {
      params.set('reps', JSON.stringify(reps))
    }
  }
  const query = params.toString()
  return query ? `?${query}` : ''
}
