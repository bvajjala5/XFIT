// Goal-aware workout recommendation for Home's "Start a workout" card.
//
// The library is intentionally small and ordered by convenience, not by what
// suits the person. Picking the first unplanned workout therefore kept landing
// on the same entry (usually Core Crusher). This helper scores the whole
// library against the saved goal, preferred training types, experience level,
// session length and recent history, then uses a stable daily tie-break so two
// equally good sessions rotate instead of one always winning.

import { plannedWorkoutMinutes } from './exerciseTiming.js'
import { normalizeEquipmentIds } from './equipment.js';
import { equipmentProfile, exerciseRequirementIds, workoutEquipmentStatus } from './workoutPersonalization.js';

const GOAL_WEIGHTS = {
  lose_weight: { hiit: 6, cardio: 6, strength: 2, mobility: 1, yoga: 1 },
  build_muscle: { strength: 6, hiit: 2, cardio: 1.5, mobility: 1, yoga: 1 },
  improve_endurance: { cardio: 6, hiit: 5, strength: 1.5, mobility: 1, yoga: 1 },
  flexibility: { mobility: 6, yoga: 5, strength: 1.5, cardio: 1, hiit: 0.5 },
}

const DEFAULT_WEIGHTS = { strength: 3, cardio: 3, hiit: 2.5, mobility: 2, yoga: 2 }

const LEVELS = { beginner: 0, intermediate: 1, advanced: 2 }

const TYPE_LABELS = {
  hiit: 'HIIT',
  cardio: 'Cardio',
  strength: 'Strength',
  mobility: 'Mobility',
  yoga: 'Yoga',
}

function normalizeType(value) {
  const type = String(value || '').toLowerCase().replace(/\s+/g, '_')
  // Runs are saved as `run`; they belong to the same conditioning bucket.
  return type === 'run' || type === 'running' ? 'cardio' : type
}

export function workoutType(workout) {
  return normalizeType(workout?.type || workout?.category)
}

export function workoutTypeLabel(workout) {
  const type = workoutType(workout)
  return TYPE_LABELS[type] || type.replace(/_/g, ' ') || 'Workout'
}

/**
 * Equipment tags one exercise needs: the demo-video registry wins when
 * the exercise is registered; otherwise tokenize its equipment text.
 * Empty set = bodyweight (always doable).
 */
export function exerciseEquipmentTags(exercise) {
  return new Set(exerciseRequirementIds(exercise));
}

/**
 * Subset rule for suggestions: a workout fully fits when every exercise's
 * tags are a subset of what the user owns. `swappable` is the narrow middle
 * ground — at most two exercises, each missing exactly one piece.
 */
export function workoutEquipmentFit(workout, ownedIds = []) {
  const owned = new Set(normalizeEquipmentIds(ownedIds).filter((id) => id !== 'none'));
  const exercises = Array.isArray(workout?.exercises) && workout.exercises.length
    ? workout.exercises
    : [workout];
  let anyNeeded = false;
  let unsatisfiable = 0;
  let swappable = true;
  const missing = new Set();
  for (const exercise of exercises) {
    const tags = exerciseEquipmentTags(exercise);
    if (tags.size) anyNeeded = true;
    const exMissing = [...tags].filter((id) => !owned.has(id));
    if (exMissing.length) {
      unsatisfiable += 1;
      exMissing.forEach((id) => missing.add(id));
      if (exMissing.length > 1) swappable = false;
    }
  }
  return {
    anyNeeded,
    unsatisfiable,
    missing: [...missing],
    fullySatisfiable: unsatisfiable === 0,
    swappable: anyNeeded && unsatisfiable > 0 && unsatisfiable <= 2 && swappable,
  };
}

/**
 * Find a shorter library session with the same focus, using only workouts the
 * person can actually do with their saved equipment. Pure and read-only.
 */
export function pickShorterWorkout(library, workout, durationMinutes, profile = {}) {
  const currentId = workout?.id
  const currentType = normalizeType(workout?.type)
  const currentCategory = normalizeType(workout?.category)
  const duration = Math.max(1, Math.round(Number(durationMinutes) || 0))
  const knownEquipment = equipmentProfile(profile).known
  const options = (Array.isArray(library) ? library : [])
    .filter((w) => w?.id && w.id !== currentId && w.id !== 'locked-in')
    .filter((w) => !knownEquipment || workoutEquipmentStatus(w, profile).compatible)
    .map((w) => ({
      id: w.id,
      title: w.title || w.name || 'Workout',
      minutes: Math.max(1, plannedWorkoutMinutes(w) || 1),
      type: normalizeType(w.type),
      category: normalizeType(w.category),
    }));

  const shorter = options.filter((option) => option.minutes < duration);
  const tiers = [
    shorter.filter((option) => option.type === currentType && option.category === currentCategory),
    shorter.filter((option) => option.type === currentType),
    shorter.filter((option) => option.category === currentCategory),
    shorter,
  ];
  const pool = tiers.find((list) => list.length > 0);
  if (!pool?.length) return null;
  return pool.slice().sort((a, b) => b.minutes - a.minutes || a.title.localeCompare(b.title))[0];
}

export function workoutEquipmentTokens(workout) {
  return new Set(workoutEquipmentStatus(workout).requiredIds);
}

function workoutMinutes(workout) {
  // The catalog duration is the intended session length and is stable even when
  // exercise-level timing is being edited. Fall back to the player's planned
  // duration only when an entry has no catalog value.
  const catalog = Number(workout?.duration ?? workout?.estimated_duration)
  if (Number.isFinite(catalog) && catalog > 0) return catalog
  return Math.max(1, plannedWorkoutMinutes(workout) || 30)
}

function logType(log) {
  return normalizeType(log?.workout_type || log?.workoutType || log?.type)
}

function recentLogs(logs) {
  return Array.isArray(logs) ? logs.slice(0, 8) : []
}

// FNV-1a: a tiny stable hash for deterministic daily rotation. No randomness,
// so the same workout does not jump around between renders on the same day.
function stableHash(value) {
  let hash = 2166136261
  const text = String(value)
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

/** Score one workout against the person's saved profile and recent history. */
export function scoreWorkout(workout, {
  profile = {},
  logs = [],
} = {}) {
  const type = workoutType(workout)
  const weights = GOAL_WEIGHTS[profile?.fitness_goal] || DEFAULT_WEIGHTS
  let score = weights[type] ?? 1

  const preferred = Array.isArray(profile?.preferred_types)
    ? profile.preferred_types.map(normalizeType)
    : []
  if (preferred.includes(type)) score += 3

  // Equipment compatibility: strongly prefer sessions the person can
  // actually do with what they told us they have (onboarding/Profile).
  const equipment = equipmentProfile(profile)
  const status = workoutEquipmentStatus(workout, profile)
  if (equipment.known) {
    if (status.compatible) {
      // Bodyweight sessions are always doable; compatible gear sessions also
      // get a lift so a matching split beats an unrelated one.
      score += status.requiredIds.length ? 4 : 3
    } else {
      // Missing one piece still costs more than a compatible session, and
      // missing several costs more than missing one.
      score -= 4 + status.missingIds.length * 2
    }
  }

  const level = LEVELS[String(profile?.experience_level || '').toLowerCase()]
  const workoutLevel = LEVELS[String(workout?.difficulty || '').toLowerCase()]
  if (level != null && workoutLevel != null) {
    const gap = Math.abs(level - workoutLevel)
    score += gap === 0 ? 2 : gap === 1 ? 0.5 : -1.5
  }

  // Match the session length the person chose during onboarding. Very short
  // sessions are fine when they asked for one, but not as a default suggestion.
  const target = Number(profile?.session_minutes) || 30
  const durationGap = Math.abs(workoutMinutes(workout) - target)
  score += durationGap <= 10 ? 2 : durationGap <= 20 ? 0.75 : durationGap <= 30 ? 0 : -1

  // Encourage variety: repeated types and the exact same session lose points.
  const history = recentLogs(logs)
  const sameType = history.slice(0, 5).filter((log) => logType(log) === type).length
  score -= Math.min(2.4, sameType * 0.9)

  const recentIds = new Set(
    history.map((log) => log?.workout_id || log?.workoutId).filter(Boolean).map(String),
  )
  if (recentIds.has(String(workout?.id))) score -= 3

  return score
}

/**
 * Pick the best unplanned workout. Ties rotate by day so a small library does
 * not show the same session every time. Returns null when nothing is available.
 */
export function pickRecommendedWorkout(workouts = [], {
  plannedIds = [],
  profile = {},
  logs = [],
  dayKey = '',
} = {}) {
  const planned = new Set((plannedIds || []).map(String))
  const available = (Array.isArray(workouts) ? workouts : [])
    .filter((workout) => workout?.id && !planned.has(String(workout.id)))
  if (!available.length) return null

  // When we know the person's equipment, recommend only doable sessions. If
  // nothing is compatible (e.g. user only saved gear workouts), fall back to
  // the full pool so the caller can still suggest something and surface the
  // equipment note instead of returning nothing.
  let candidates = available
  if (equipmentProfile(profile).known) {
    const compatible = available.filter((workout) => workoutEquipmentStatus(workout, profile).compatible)
    if (compatible.length) candidates = compatible
  }

  const scored = candidates.map((workout) => ({
    workout,
    score: scoreWorkout(workout, { profile, logs }),
  }))
  const best = Math.max(...scored.map((entry) => entry.score))
  // Treat a near-tie as a tie. This keeps the chosen session stable while still
  // allowing equally suitable sessions to rotate across days.
  const leaders = scored.filter((entry) => best - entry.score < 0.25)
  leaders.sort((a, b) => (
    stableHash(`${dayKey}:${a.workout.id}`) - stableHash(`${dayKey}:${b.workout.id}`)
  ))
  return leaders[0].workout
}
