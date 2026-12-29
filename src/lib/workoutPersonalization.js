// One source of truth for "which workouts/exercises fit this person's
// onboarding + Profile answers". Recommendations, the Plan page, AI builders
// and the exercise browser all call these helpers so a bodyweight-only answer
// is respected everywhere instead of only in one scoring loop.

import { plannedWorkoutMinutes } from './exerciseTiming.js';
import { equipmentLabel, normalizeEquipmentIds } from './equipment.js';
import { VITAL_DEMOS, vitalDemoForExercise } from './vitalDemos.js';

/** Requirement-only ids (not part of the selectable equipment checklist). */
export const REQUIREMENT_ONLY_EQUIPMENT = Object.freeze([
  'captain_chair',
  'treadmill',
]);

/**
 * Read the equipment answers saved by onboarding/Profile.
 * `known` is false for older accounts that never answered, so nothing is hidden
 * or warned about from an empty profile. `bodyweightOnly` is true when the
 * person explicitly answered "Bodyweight / None" (or only legacy ids that have
 * no current equivalent).
 */
export function equipmentProfile(profile = {}) {
  const raw = Array.isArray(profile?.equipment_access) ? profile.equipment_access : null;
  const known = Array.isArray(raw) && raw.length > 0;
  const normalized = normalizeEquipmentIds(raw || []);
  const owned = normalized.filter((id) => id !== 'none');
  return {
    known,
    owned,
    ownedSet: new Set(owned),
    bodyweightOnly: known && owned.length === 0,
  };
}

const EQUIPMENT_TEXT_RULES = [
  [/dumbbell|kettlebell/i, 'dumbbells'],
  [/barbell/i, 'barbell'],
  [/pull[- ]?up|chin[- ]?up/i, 'pull_up_bar'],
  [/power rack|squat rack/i, 'power_rack'],
  [/dip station|dip bars|parallel bars/i, 'dip_bars'],
  [/cable|pulley|lat pulldown|leverage|machine/i, 'cable_pulley'],
  [/plyo|jump box|step box/i, 'plyo_box'],
  [/medicine ball|slam ball|stability ball|exercise ball/i, 'medicine_ball'],
  [/bench/i, 'bench'],
  [/\bgym\b/i, 'barbell'],
];

/** Turn free-text equipment labels (legacy workouts) into taxonomy ids. */
export function equipmentIdsFromText(text) {
  const lowered = String(text || '').toLowerCase();
  if (!lowered) return [];
  const out = [];
  for (const [pattern, id] of EQUIPMENT_TEXT_RULES) {
    if (pattern.test(lowered) && !out.includes(id)) out.push(id);
  }
  return out;
}

/** Equipment ids one exercise needs. Empty = bodyweight-only. */
export function exerciseRequirementIds(exerciseOrName) {
  const name = typeof exerciseOrName === 'string' ? exerciseOrName : exerciseOrName?.name;
  const vital = vitalDemoForExercise(name);
  // The matched demo's metadata is authoritative. Legacy free-text equipment
  // fields (e.g. an old "Barbell RDL" entry whose demo is the dumbbell RDL)
  // must not re-add gear the bundled exercise does not actually need.
  if (vital) return [...vital.equipmentIds];
  if (typeof exerciseOrName === 'object' && typeof exerciseOrName?.equipment === 'string') {
    return equipmentIdsFromText(exerciseOrName.equipment);
  }
  return [];
}

/** Equipment ids one workout needs, taken from its exercises (or legacy tag). */
export function workoutRequirementIds(workout = {}) {
  const exercises = Array.isArray(workout?.exercises) ? workout.exercises : [];
  const ids = [];
  const add = (id) => { if (id && !ids.includes(id)) ids.push(id); };
  if (exercises.length === 0) {
    equipmentIdsFromText(workout?.equipment).forEach(add);
    return ids;
  }
  let unresolved = 0;
  for (const exercise of exercises) {
    const name = typeof exercise === 'string' ? exercise : exercise?.name;
    const vital = vitalDemoForExercise(name);
    const explicit = !vital && typeof exercise === 'object' ? equipmentIdsFromText(exercise?.equipment) : [];
    const before = ids.length;
    if (vital) vital.equipmentIds.forEach(add);
    explicit.forEach(add);
    if (!vital && ids.length === before && explicit.length === 0) unresolved += 1;
  }
  // A workout whose exercise names are all unknown legacy text has no reliable
  // per-exercise metadata; fall back to its own equipment tag rather than
  // calling it bodyweight.
  if (ids.length === 0 && unresolved > 0) equipmentIdsFromText(workout?.equipment).forEach(add);
  return ids;
}

export function equipmentListLabel(ids = []) {
  const labels = [...new Set((ids || []).filter(Boolean).map((id) => equipmentLabel(id)))];
  return labels.length ? labels.join(', ') : 'Bodyweight';
}

/** Stable key for the person's equipment answers (used by saved split copies). */
export function profileEquipmentKey(profile = {}) {
  const { known, owned } = equipmentProfile(profile);
  if (!known) return 'any';
  if (!owned.length) return 'bw';
  return [...owned].sort().join('-');
}

/** Display label for a workout's actual exercise requirements. */
export function workoutEquipmentLabel(workout = {}) {
  const ids = workoutRequirementIds(workout);
  if (ids.length) return equipmentListLabel(ids);
  const hasExercises = Array.isArray(workout?.exercises) && workout.exercises.length > 0;
  if (hasExercises) return 'Bodyweight';
  const tag = String(workout?.equipment || '').trim();
  return tag || 'Bodyweight';
}

export function equipmentWarningText(missingLabels = []) {
  const labels = [...new Set((missingLabels || []).filter(Boolean))];
  if (!labels.length) return '';
  return `These workouts include equipment you might not have: ${labels.join(', ')}.`;
}

export function equipmentCardNote(missingLabels = []) {
  const labels = [...new Set((missingLabels || []).filter(Boolean))];
  if (!labels.length) return '';
  return `Includes equipment you might not have: ${labels.join(', ')}`;
}

/** Compatibility of one exercise with the person's equipment answers. */
export function exerciseEquipmentStatus(exerciseOrName, profile = {}) {
  const { known, owned, ownedSet } = equipmentProfile(profile);
  const requiredIds = exerciseRequirementIds(exerciseOrName);
  const missingIds = known ? requiredIds.filter((id) => !ownedSet.has(id)) : [];
  const missingLabels = missingIds.map((id) => equipmentLabel(id));
  return {
    known,
    owned,
    requiredIds,
    missingIds,
    missingLabels,
    compatible: !known || missingIds.length === 0,
    warning: equipmentWarningText(missingLabels),
  };
}

/** Compatibility of one workout with the person's equipment answers. */
export function workoutEquipmentStatus(workout, profile = {}) {
  const { known, owned, ownedSet } = equipmentProfile(profile);
  const requiredIds = workoutRequirementIds(workout);
  const missingIds = known ? requiredIds.filter((id) => !ownedSet.has(id)) : [];
  const missingLabels = missingIds.map((id) => equipmentLabel(id));
  return {
    known,
    owned,
    requiredIds,
    missingIds,
    missingLabels,
    compatible: !known || missingIds.length === 0,
    warning: equipmentWarningText(missingLabels),
    note: equipmentCardNote(missingLabels),
  };
}

/** Split a workout list into doable-now vs needs-unowned-equipment groups. */
export function classifyWorkouts(workouts = [], profile = {}) {
  const compatible = [];
  const incompatible = [];
  for (const workout of Array.isArray(workouts) ? workouts : []) {
    const status = workoutEquipmentStatus(workout, profile);
    (status.compatible ? compatible : incompatible).push({ workout, status });
  }
  const missingLabels = [...new Set(incompatible.flatMap((entry) => entry.status.missingLabels))];
  return {
    compatible,
    incompatible,
    missingLabels,
    warning: equipmentWarningText(missingLabels),
  };
}

export function partitionWorkoutsByEquipment(workouts = [], profile = {}) {
  const grouped = classifyWorkouts(workouts, profile);
  return {
    compatible: grouped.compatible.map((entry) => entry.workout),
    incompatible: grouped.incompatible.map((entry) => entry.workout),
    missingLabels: grouped.missingLabels,
    warning: grouped.warning,
  };
}

/** Packaged exercises the person can do with their saved equipment. */
export function allowedVitalDemos(profile = {}) {
  const { known, ownedSet } = equipmentProfile(profile);
  if (!known) return VITAL_DEMOS;
  return VITAL_DEMOS.filter((demo) => demo.equipmentIds.every((id) => ownedSet.has(id)));
}

export function allowedExerciseNames(profile = {}) {
  return allowedVitalDemos(profile).map((demo) => demo.name);
}

/** Profile facts as short lines for the AI workout/plan system prompts. */
export function personalizationContextLines(profile = {}) {
  const equipment = equipmentProfile(profile);
  const lines = [];
  if (!equipment.known) {
    lines.push('Equipment available: not specified — prefer bodyweight or minimal-equipment exercises and note any gear needed.');
  } else if (equipment.bodyweightOnly) {
    lines.push('Equipment available: bodyweight only (no equipment). Use ONLY bodyweight exercises — never include dumbbells, barbells, cable, machines, benches, pull-up bars or any gear.');
  } else {
    lines.push(`Equipment available: ${equipmentListLabel(equipment.owned)}. Use only exercises doable with this equipment plus bodyweight.`);
  }
  if (profile?.fitness_goal) lines.push(`Fitness goal: ${String(profile.fitness_goal).replace(/_/g, ' ')}`);
  if (profile?.experience_level) lines.push(`Experience level: ${profile.experience_level}`);
  if (Array.isArray(profile?.preferred_types) && profile.preferred_types.length) {
    lines.push(`Preferred training: ${profile.preferred_types.join(', ')}`);
  }
  if (profile?.session_minutes) lines.push(`Preferred session length: ${profile.session_minutes} minutes`);
  if (profile?.training_days) lines.push(`Trains ${profile.training_days} days per week`);
  return lines;
}

// Ordered substitutions for common movements. The first allowed name wins, so
// bodyweight-only users get sensible bodyweight swaps while equipped users keep
// their own equipment. These are only consulted when the model/saved workout
// used an exercise the person cannot do (or that has no bundled demo).
const MOVEMENT_FALLBACKS = [
  [/bench press|chest press|\bfly\b|chest fly|push[\s-]?up|push up|\bdip\b/i, ['Push-Up', 'Kneeling Push-Up', 'Close-Grip Push-Up', 'Diamond Push-Up', 'Chest Dip']],
  [/squat|leg press|split squat|lunge|step[\s-]?up|pistol/i, ['Supported Deep Squat', 'Forward Lunge', 'Pelvic Tilt Into Bridge', 'Dumbbell Goblet Squat']],
  [/deadlift|romanian|rdl|leg curl|hamstring|hinge|good morning|back extension/i, ['Single-Leg Hamstring Slide', 'Nordic Hamstring Curl', 'Pelvic Tilt Into Bridge', 'Dumbbell Romanian Deadlift']],
  [/lat pulldown|pulldown|pull[\s-]?up|chin[\s-]?up|\brow\b|row|face pull/i, ['Prone Back Extension', 'Upward Facing Dog', 'Prone Alternating Leg Raise', 'Dumbbell Bent Over Row']],
  [/shoulder press|overhead press|military press|arnold|front raise|lateral raise|shrug|upright row/i, ['Push-Up', 'Close-Grip Push-Up', 'Spine Twist', 'Dumbbell Seated Shoulder Press']],
  [/curl|triceps|pushdown|skull|kickback|extension/i, ['Close-Grip Push-Up', 'Bench Dip On Floor', 'Diamond Push-Up', 'Forearm Push-Up', 'Dumbbell Biceps Curl']],
  [/crunch|sit[\s-]?up|plank|twist|leg raise|knee raise|hollow|dead bug|v[\s-]?up|core|\bab\b|abs/i, ['Side Plank', 'Lying Reverse Crunch', 'Lying Crunch', 'Lying Oblique Crunch', 'Lying Bicycle Crunch']],
  [/calf|calves/i, ['Standing Calf Raise']],
  [/glute|bridge|hip thrust|hip raise|kickback|abduction/i, ['Pelvic Tilt Into Bridge', 'Prone Alternating Leg Raise', 'Side Plank']],
  [/run|jog|cardio|jump|hiit|burpee|mountain climber|jumping jack|high knees/i, ['Half-Squat Jump', 'Run', 'Plyometric Push-Up']],
  [/stretch|mobility|yoga|warm[\s-]?up/i, ['Upward Facing Dog', 'Dynamic Chest Stretch', 'Triceps Stretch', 'Standing Lateral Stretch']],
];

const BODY_PART_HINTS = [
  [/chest|push|press|fly|dip/i, 'chest'],
  [/back|row|pull|lat|chin/i, 'back'],
  [/shoulder|delt|raise/i, 'shoulders'],
  [/bicep|tricep|curl|arm/i, 'upper arms'],
  [/quad|squat|lunge|leg/i, 'upper legs'],
  [/hamstring|deadlift|glute|hip|bridge/i, 'upper legs'],
  [/calf|calves/i, 'lower legs'],
  [/ab|core|crunch|plank|twist|waist|sit[\s-]?up/i, 'waist'],
];

function findVitalReplacement(originalName, profile, used, originalVital = null, fallbackPool = null) {
  const allowed = allowedVitalDemos(profile).filter((demo) => !used.has(demo.name));
  if (!allowed.length) return null;
  const loosePool = fallbackPool
    ? allowed.filter((demo) => fallbackPool.includes(demo.name))
    : [];
  const pools = loosePool.length ? [loosePool, allowed] : [allowed];

  for (const [pattern, preferredNames] of MOVEMENT_FALLBACKS) {
    if (!pattern.test(originalName)) continue;
    for (const name of preferredNames) {
      for (const pool of pools) {
        const hit = pool.find((demo) => demo.name.toLowerCase() === name.toLowerCase());
        if (hit) return hit;
      }
    }
  }
  if (originalVital?.target) {
    for (const pool of pools) {
      const hit = pool.find((demo) => demo.target === originalVital.target && demo.category === originalVital.category);
      if (hit) return hit;
    }
  }
  if (originalVital?.bodyPart) {
    for (const pool of pools) {
      const hit = pool.find((demo) => demo.bodyPart === originalVital.bodyPart && demo.category === originalVital.category);
      if (hit) return hit;
    }
  }
  for (const [pattern, bodyPart] of BODY_PART_HINTS) {
    if (!pattern.test(originalName)) continue;
    for (const pool of pools) {
      const hit = pool.find((demo) => demo.bodyPart === bodyPart);
      if (hit) return hit;
    }
  }
  return allowed.find((demo) => demo.category === 'strength') || allowed[0];
}

/**
 * Make an exercise list safe to show/start for this profile:
 * - names canonicalize to the bundled demo pack (so every move has a demo),
 * - moves needing unowned equipment are swapped for compatible ones,
 * - duplicates are skipped,
 * - and a plain-language change notice is returned for the UI.
 */
export function applyProfileToExercises(exercises = [], profile = {}, { fallbackPool = null } = {}) {
  const equipment = equipmentProfile(profile);
  const used = new Set();
  const out = [];
  const changes = [];
  const removed = [];

  for (const raw of Array.isArray(exercises) ? exercises : []) {
    const isString = typeof raw === 'string';
    const exercise = isString ? { name: raw } : { ...raw };
    const originalName = String(exercise.name || '').trim();
    if (!originalName) continue;
    const vital = vitalDemoForExercise(originalName);
    let chosen = vital?.name || originalName;
    const originalStatus = exerciseEquipmentStatus({ ...exercise, name: chosen }, profile);
    let replaced = false;

    if (!vital || (equipment.known && !originalStatus.compatible)) {
      const replacement = findVitalReplacement(originalName, profile, used, vital, fallbackPool);
      if (!replacement) {
        removed.push({ name: originalName, reason: vital ? 'equipment' : 'library' });
        continue;
      }
      const reason = vital && equipment.known && !originalStatus.compatible ? 'equipment' : 'library';
      changes.push({ from: originalName, to: replacement.name, reason });
      chosen = replacement.name;
      replaced = true;
    }

    if (used.has(chosen)) {
      removed.push({ name: originalName, reason: 'duplicate' });
      continue;
    }
    used.add(chosen);
    const next = { ...exercise, name: chosen };
    // The bundled exercise's metadata is authoritative; drop stale free-text
    // equipment from replaced/canonicalized entries so it cannot re-add gear.
    if (replaced || vital) delete next.equipment;
    out.push(next);
  }

  return { exercises: out, changes, removed, notice: adjustmentNotice({ changes, removed }) };
}

export function adjustmentNotice({ changes = [], removed = [] } = {}) {
  const bits = [];
  const equipmentSwaps = changes.filter((change) => change.reason === 'equipment');
  if (equipmentSwaps.length) {
    bits.push(`Swapped ${equipmentSwaps.map((change) => `${change.from} for ${change.to}`).join(', ')} to match your equipment.`);
  }
  const librarySwaps = changes.filter((change) => change.reason === 'library');
  if (librarySwaps.length) {
    bits.push(`Swapped ${librarySwaps.map((change) => `${change.from} for ${change.to}`).join(', ')} so every exercise has a bundled demo.`);
  }
  const equipmentRemoved = removed.filter((item) => item.reason === 'equipment');
  if (equipmentRemoved.length) {
    bits.push(`Removed ${equipmentRemoved.map((item) => item.name).join(', ')} — needs equipment you don't have.`);
  }
  const libraryRemoved = removed.filter((item) => item.reason === 'library');
  if (libraryRemoved.length) {
    bits.push(`Skipped ${libraryRemoved.map((item) => item.name).join(', ')} — no bundled demo.`);
  }
  return bits.join(' ');
}

/** Apply equipment + demo canonicalization to a parsed AI/legacy workout. */
export function personalizeWorkout(workout, profile = {}) {
  const result = applyProfileToExercises(workout?.exercises || [], profile);
  return {
    workout: {
      ...workout,
      exercises: result.exercises,
      estimated_duration: plannedWorkoutMinutes({ exercises: result.exercises }),
    },
    changes: result.changes,
    removed: result.removed,
    notice: result.notice,
  };
}

/** Apply the same rules to every training day of a parsed AI plan. */
export function personalizePlanDays(days = [], profile = {}) {
  const changes = [];
  const removed = [];
  const out = (Array.isArray(days) ? days : []).map((day) => {
    if (!day || day.isRest || !Array.isArray(day.exercises) || day.exercises.length === 0) return day;
    const result = applyProfileToExercises(day.exercises, profile);
    changes.push(...result.changes);
    removed.push(...result.removed);
    return { ...day, exercises: result.exercises, minutes: plannedWorkoutMinutes({ exercises: result.exercises }) };
  });
  return { days: out, changes, removed, notice: adjustmentNotice({ changes, removed }) };
}

/** First doable exercise in the bundle (used by "Add Exercise" defaults). */
export function firstAllowedVitalDemo(profile = {}) {
  return allowedVitalDemos(profile)[0] || VITAL_DEMOS[0];
}
