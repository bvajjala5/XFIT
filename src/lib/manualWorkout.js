// Pure helpers for the manual custom workout builder.
// No browser or Firebase imports so `node --test` can exercise it directly.

import { plannedWorkoutMinutes } from './exerciseTiming.js'
import { VITAL_DEMOS, vitalDemoForExercise } from './vitalDemos.js'

export const MANUAL_WORKOUT_NAME_MAX = 80
export const MANUAL_DESCRIPTION_MAX = 240
export const MANUAL_MAX_EXERCISES = 40

export const MANUAL_TYPES = Object.freeze(['strength', 'hiit', 'cardio', 'yoga', 'mobility'])
export const MANUAL_DIFFICULTIES = Object.freeze(['beginner', 'intermediate', 'advanced'])

export const MANUAL_LIMITS = Object.freeze({
  sets: Object.freeze({ min: 1, max: 20 }),
  reps: Object.freeze({ min: 1, max: 100 }),
  rest: Object.freeze({ min: 0, max: 300 }),
})

export const MANUAL_DEFAULTS = Object.freeze({ sets: 3, reps: 10, restSeconds: 30 })

const clampInt = (value, fallback, min, max) => {
  const n = Math.round(Number(value))
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback
}

const BODY_PART_GROUPS = Object.freeze({
  chest: 'chest',
  back: 'back',
  shoulders: 'shoulders',
  'upper arms': 'arms',
  'lower arms': 'arms',
  waist: 'core',
  'upper legs': 'legs',
  'lower legs': 'legs',
  cardio: 'cardio',
})

export const MANUAL_BODY_PART_FILTERS = Object.freeze([
  { key: 'all', label: 'All' },
  { key: 'chest', label: 'Chest' },
  { key: 'back', label: 'Back' },
  { key: 'shoulders', label: 'Shoulders' },
  { key: 'arms', label: 'Arms' },
  { key: 'core', label: 'Core' },
  { key: 'legs', label: 'Legs' },
  { key: 'cardio', label: 'Cardio' },
])

export function manualBodyPartGroup(bodyPart) {
  return BODY_PART_GROUPS[String(bodyPart || '').toLowerCase()] || 'other'
}

function buildExerciseCatalog() {
  // The demo pack has a few duplicate names. Keep one canonical entry per name
  // so the picker and saved documents always point at the same demo.
  const seen = new Set()
  const entries = []
  for (const demo of VITAL_DEMOS) {
    const canonical = vitalDemoForExercise(demo.name) || demo
    if (seen.has(canonical.name)) continue
    seen.add(canonical.name)
    entries.push({
      ...canonical,
      bodyPartGroup: manualBodyPartGroup(canonical.bodyPart),
    })
  }
  return entries.sort((a, b) => a.name.localeCompare(b.name, 'en'))
}

export const MANUAL_EXERCISE_CATALOG = Object.freeze(buildExerciseCatalog())

/** Create one editable exercise with safe defaults from a library demo or name. */
export function makeManualExercise(demoOrName, overrides = {}) {
  const demo = typeof demoOrName === 'string' ? vitalDemoForExercise(demoOrName) : demoOrName
  const canonical = vitalDemoForExercise(demo?.name) || demo
  const name = canonical?.name || String(typeof demoOrName === 'string' ? demoOrName : demoOrName?.name || '').trim()
  const sets = clampInt(overrides.sets ?? MANUAL_DEFAULTS.sets, MANUAL_DEFAULTS.sets, MANUAL_LIMITS.sets.min, MANUAL_LIMITS.sets.max)
  const reps = clampInt(overrides.reps ?? MANUAL_DEFAULTS.reps, MANUAL_DEFAULTS.reps, MANUAL_LIMITS.reps.min, MANUAL_LIMITS.reps.max)
  const rest = clampInt(overrides.rest_seconds ?? MANUAL_DEFAULTS.restSeconds, MANUAL_DEFAULTS.restSeconds, MANUAL_LIMITS.rest.min, MANUAL_LIMITS.rest.max)
  return {
    name,
    sets,
    reps: String(reps),
    duration_seconds: null,
    rest_seconds: rest,
  }
}

/** Move one exercise up/down. Returns the same array when the move is out of bounds. */
export function moveManualExercise(exercises, index, direction) {
  const list = Array.isArray(exercises) ? exercises : []
  const to = index + direction
  if (index < 0 || index >= list.length || to < 0 || to >= list.length) return list
  const next = [...list]
  const [item] = next.splice(index, 1)
  next.splice(to, 0, item)
  return next
}

/**
 * Build the persisted custom workout document. Unknown exercise names and
 * duplicates are dropped; numbers are clamped to the builder's limits.
 * Timestamps are added by the save function in aiPlans.js.
 */
export function manualWorkoutDoc(draft = {}) {
  const name = String(draft.name || '').trim().slice(0, MANUAL_WORKOUT_NAME_MAX)
  const seen = new Set()
  const exercises = []
  for (const raw of Array.isArray(draft.exercises) ? draft.exercises : []) {
    if (exercises.length >= MANUAL_MAX_EXERCISES) break
    const demo = vitalDemoForExercise(raw?.name)
    if (!demo || seen.has(demo.name)) continue
    seen.add(demo.name)
    exercises.push(makeManualExercise(demo, raw || {}))
  }
  const minutes = exercises.length ? plannedWorkoutMinutes({ exercises }) : 0
  return {
    name,
    title: name,
    type: MANUAL_TYPES.includes(draft.type) ? draft.type : 'strength',
    difficulty: MANUAL_DIFFICULTIES.includes(draft.difficulty) ? draft.difficulty : 'intermediate',
    description: String(draft.description || '').trim().slice(0, MANUAL_DESCRIPTION_MAX),
    exercises,
    duration: minutes,
    estimated_duration: minutes,
    calories_estimate: minutes * 7,
    source: 'manual',
  }
}

/** Human-readable blocking errors for the builder before saving. */
export function manualWorkoutErrors(draft = {}) {
  const errors = []
  if (!String(draft.name || '').trim()) errors.push('Give your workout a name.')
  const doc = manualWorkoutDoc(draft)
  if (!doc.exercises.length) errors.push('Add at least one exercise from the library.')
  return errors
}

/** Total working sets across the current draft, for the summary row. */
export function manualTotalSets(exercises = []) {
  return (Array.isArray(exercises) ? exercises : []).reduce(
    (sum, exercise) => sum + clampInt(exercise?.sets, MANUAL_DEFAULTS.sets, MANUAL_LIMITS.sets.min, MANUAL_LIMITS.sets.max),
    0,
  )
}
