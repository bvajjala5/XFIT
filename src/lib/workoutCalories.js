// Workout calorie estimates — MET model.
//
// kcal = MET * 3.5 * weightKg / 200 * minutes
// Activity anchors from the 2024 Adult Compendium:
// https://pacompendium.com/conditioning-exercise/ (02032 bodyweight 6,
// 02035 moderate circuit 5, 02040 vigorous circuit 7.5, 02210–02214
// intervals 7–11, 02101 stretching and 02150 Hatha yoga 2.3).
// Broad app categories blend activities, e.g. strength circuits fall between
// bodyweight and vigorous circuits. The blends, difficulty adjustments and
// fallback rest fractions are estimates, not individual measurements.
// Explicit rest and transitions use a separate recovery rate when known.
import { plannedWorkoutSeconds } from './exerciseTiming.js'

/** Explicit fallback when the profile has no weight: an average adult. */
export const DEFAULT_WEIGHT_KG = 75
/** Nothing plausible burns faster than this, so a bad log cannot skew totals. */
export const MAX_KCAL_PER_MINUTE = 25
export const MIN_WEIGHT_KG = 30
export const MAX_WEIGHT_KG = 200
const MAX_SESSION_SECONDS = 4 * 60 * 60
const REST_MET = 1.5
const LB_PER_KG = 2.2046226218
const DEFAULT_HEIGHT_CM = 170
const DEFAULT_AGE = 30

// Activity families: working MET plus the share of the session spent
// resting/transitioning. Values sit at the upper-middle of the Compendium
// ranges so a typical class includes the effort of the working intervals
// rather than pricing the whole session like a light workout.
const MET_PROFILES = {
  hiit: { met: 10.5, restFraction: 0.14 },
  cardio: { met: 8.5, restFraction: 0.08 },
  strength: { met: 7.0, restFraction: 0.14 },
  core: { met: 6.0, restFraction: 0.12 },
  mobility: { met: 3.2, restFraction: 0.05 },
  yoga: { met: 2.5, restFraction: 0.05 },
  flexibility: { met: 2.5, restFraction: 0.05 },
  recovery: { met: 2.5, restFraction: 0.05 },
  mindfulness: { met: 1.5, restFraction: 0 },
  run: { met: 10.0, restFraction: 0.02 },
  walking: { met: 4.3, restFraction: 0.02 },
  cycling: { met: 7.8, restFraction: 0.05 },
  swimming: { met: 8.3, restFraction: 0.05 },
}

const FALLBACK_PROFILE = { met: 5.8, restFraction: 0.1 }

// Self-reported difficulty nudges the working MET by a modest amount; it never
// overrides the activity family.
const INTENSITY_MULTIPLIERS = {
  easy: 0.9, beginner: 0.9, light: 0.9,
  moderate: 1, intermediate: 1, medium: 1,
  hard: 1.1, advanced: 1.1, intense: 1.1, vigorous: 1.1,
}

function metProfile(workout = {}) {
  const type = String(workout?.type || workout?.workout_type || '').toLowerCase()
  const category = String(workout?.category || workout?.workout_category || '').toLowerCase()
  // Core circuits are usually stored as type "strength"; price them as a core
  // circuit instead of a heavy lifting session.
  if (type === 'strength' && category === 'core') return MET_PROFILES.core
  if (category === 'core' && !MET_PROFILES[type]) return MET_PROFILES.core
  return MET_PROFILES[type] || MET_PROFILES[category] || FALLBACK_PROFILE
}

function intensityMultiplier(workout = {}) {
  const level = String(workout?.difficulty || workout?.intensity || workout?.level || '').toLowerCase()
  return INTENSITY_MULTIPLIERS[level] || 1
}

/** Effective session MET: working MET blended with rest/transition time. */
export function metForWorkout(workout = {}, measuredRestFraction) {
  const { met, restFraction } = metProfile(workout)
  const rest = Math.min(1, Math.max(0, measuredRestFraction ?? restFraction))
  const working = met * intensityMultiplier(workout)
  return working * (1 - rest) + REST_MET * rest
}

/**
 * Body weight in kg from the profile or a progress check-in, with an explicit
 * fallback. Accepts `weight_kg`, or `weight` with `weight_unit` (lb/lbs).
 */
export function weightKgFromProfile(profile = {}) {
  if (!profile || typeof profile !== 'object') return DEFAULT_WEIGHT_KG
  const explicit = Number(profile.weight_kg ?? profile.weightKg)
  if (Number.isFinite(explicit) && explicit > 0) {
    return Math.min(MAX_WEIGHT_KG, Math.max(MIN_WEIGHT_KG, explicit))
  }
  const raw = Number(profile.weight)
  if (Number.isFinite(raw) && raw > 0) {
    const unit = String(profile.weight_unit || profile.weightUnit || 'kg').toLowerCase()
    const kg = unit.startsWith('lb') ? Number((raw / LB_PER_KG).toFixed(1)) : raw
    return Math.min(MAX_WEIGHT_KG, Math.max(MIN_WEIGHT_KG, kg))
  }
  return DEFAULT_WEIGHT_KG
}

function weightKgFrom(options = {}) {
  const provided = Number(options?.weightKg)
  if (Number.isFinite(provided) && provided > 0) {
    return Math.min(MAX_WEIGHT_KG, Math.max(MIN_WEIGHT_KG, provided))
  }
  if (options?.profile) return weightKgFromProfile(options.profile)
  return DEFAULT_WEIGHT_KG
}

/**
 * Small profile adjustment on top of body weight, from the same
 * Mifflin-St Jeor terms used for resting energy: sex, age and height shift
 * the effective mass modestly at the same body weight. Missing fields are
 * neutral, and under-18 profiles stay conservative (never above the neutral
 * estimate). The factor is clamped so a typo cannot inflate a burn estimate.
 */
export function profileMetFactor(profile = {}) {
  if (!profile || typeof profile !== 'object') return 1
  const sexRaw = String(profile.sex || profile.gender || '').toLowerCase()
  const height = Number(profile.height_cm ?? profile.heightCm ?? profile.height)
  const age = Number(profile.age)
  const hasSex = sexRaw.startsWith('f') || sexRaw.startsWith('m')
  const hasHeight = Number.isFinite(height) && height >= 120 && height <= 220
  const hasAge = Number.isFinite(age) && age >= 13 && age <= 100
  if (!hasSex && !hasHeight && !hasAge) return 1

  const h = hasHeight ? height : DEFAULT_HEIGHT_CM
  const a = hasAge ? age : DEFAULT_AGE
  const sexConst = sexRaw.startsWith('f') ? -161 : hasSex ? 5 : 0
  const weight = weightKgFromProfile(profile)
  const base = 6.25 * h - 5 * a + sexConst
  const reference = 6.25 * DEFAULT_HEIGHT_CM - 5 * DEFAULT_AGE + 5
  let factor = (10 * weight + base) / (10 * weight + reference)
  if (hasAge && a < 18) factor = Math.min(1, factor * 0.95)
  return Math.min(1.2, Math.max(0.82, factor))
}

/** Seconds the catalog estimate was written for. */
export function workoutReferenceSeconds(workout = {}) {
  const minutes = Number(workout?.duration ?? workout?.estimated_duration)
  if (Number.isFinite(minutes) && minutes > 0) return minutes * 60
  return plannedWorkoutSeconds(workout)
}

/** kcal for `seconds` of the given workout, using the MET model. */
function metCalories(workout, seconds, weightKg, restSeconds, profile) {
  const safeSeconds = Math.min(MAX_SESSION_SECONDS, Math.max(0, Number(seconds) || 0))
  if (safeSeconds <= 0) return 0
  const minutes = safeSeconds / 60
  const restFraction = Number.isFinite(restSeconds) ? restSeconds / seconds : undefined
  const effectiveWeight = weightKg * profileMetFactor(profile)
  const kcal = metForWorkout(workout, restFraction) * 3.5 * effectiveWeight / 200 * minutes
  return Math.round(Math.min(kcal, minutes * MAX_KCAL_PER_MINUTE))
}

/**
 * Calories shown for the whole workout at its catalog length, for the person's
 * weight when known.
 */
export function catalogCalorieEstimate(workout = {}, options = {}) {
  return metCalories(workout, workoutReferenceSeconds(workout), weightKgFrom(options), undefined, options.profile)
}

/**
 * Calories for the time actually spent in the session. Priced from the real
 * minutes at the activity's MET, so a short session is not discounted twice
 * and a long one is not capped at a fraction of its catalog value.
 */
export function estimateWorkoutCalories(workout, activeSeconds, options = {}) {
  return metCalories(workout, activeSeconds, weightKgFrom(options), options.restSeconds, options.profile)
}

/**
 * Calories for a GPS run from the moving time and distance recorded. Ensures
 * no burn is shown until the run has actually moved, and uses the same
 * profile-aware MET model as the workout player.
 */
export function estimateRunCalories(distanceMeters, activeSeconds, options = {}) {
  const meters = Number(distanceMeters)
  const seconds = Number(activeSeconds)
  if (!Number.isFinite(meters) || meters <= 0 || !Number.isFinite(seconds) || seconds <= 0) return 0
  return estimateWorkoutCalories({ type: 'run' }, seconds, options)
}

/**
 * Sanity cap for a value read back from a saved log. Older entries were
 * written before the MET model, so a one-minute core session could store 208
 * calories. A stored value is only lowered when it exceeds the model by more
 * than LOG_CAP_TOLERANCE (heart-rate/wearable logs legitimately run above a
 * population average); unknown/imported types keep their value.
 */
export const LOG_CAP_TOLERANCE = 1.4

export function capLoggedCalories(calories, durationSeconds, workout = {}, options = {}) {
  const value = Number(calories)
  if (!Number.isFinite(value) || value <= 0) {
    return Math.max(0, Number.isFinite(value) ? value : 0)
  }
  const seconds = Number(durationSeconds)
  if (!Number.isFinite(seconds) || seconds <= 0) return Math.max(0, value)
  const type = String(workout?.type || workout?.workout_type || '').toLowerCase()
  const category = String(workout?.category || workout?.workout_category || '').toLowerCase()
  if (workout?.calorie_model === 'met-v1') {
    // New logs already include the user's weight and real rest time. Never
    // re-price them at a different weight or store body weight in a log.
    return Math.min(value, Math.round(Math.min(seconds, MAX_SESSION_SECONDS) * MAX_KCAL_PER_MINUTE / 60))
  }
  if (!MET_PROFILES[type] && category !== 'core') return Math.max(0, value)
  const model = metCalories(workout, seconds, weightKgFrom(options), undefined, options.profile)
  if (model <= 0) return Math.max(0, value)
  const cap = Math.round(model * LOG_CAP_TOLERANCE)
  return Math.max(0, Math.min(value, cap))
}
