// Eligible movements for Focus Mode. Focus Mode is a manual, in-app check-in
// today; the fixed list means a future native build can match and count the
// same movement instead of guessing from free text or misspellings.
//
// Keep this list rep-based only. Holds, timed carsio and anything the app
// cannot count reliably are intentionally excluded.

export const FOCUS_ACTIVITIES = Object.freeze([
  { key: 'pushups', label: 'Push-ups', defaultReps: 10 },
  { key: 'squats', label: 'Bodyweight squats', defaultReps: 15 },
  { key: 'situps', label: 'Sit-ups', defaultReps: 10 },
  { key: 'glute-bridges', label: 'Glute bridges', defaultReps: 15 },
  { key: 'jumping-jacks', label: 'Jumping jacks', defaultReps: 20 },
  { key: 'burpees', label: 'Burpees', defaultReps: 10 },
  { key: 'mountain-climbers', label: 'Mountain climbers', defaultReps: 20 },
  { key: 'high-knees', label: 'High knees', defaultReps: 20 },
]);

export const FOCUS_REP_OPTIONS = Object.freeze([5, 10, 15, 20, 25, 30, 40, 50]);

export const DEFAULT_FOCUS_ACTIVITY = FOCUS_ACTIVITIES[0];

export function getFocusActivity(key) {
  return FOCUS_ACTIVITIES.find((activity) => activity.key === key) || null;
}

/** Keep persisted state valid even after the eligible list changes. */
export function normalizeFocusActivity(key) {
  return getFocusActivity(key) ? key : DEFAULT_FOCUS_ACTIVITY.key;
}

export function normalizeFocusReps(value, activityKey = DEFAULT_FOCUS_ACTIVITY.key) {
  const activity = getFocusActivity(normalizeFocusActivity(activityKey));
  const number = Math.round(Number(value));
  if (!Number.isFinite(number) || number < 1) return activity.defaultReps;
  // Snap to the nearest offered option so older saved state stays usable.
  return FOCUS_REP_OPTIONS.reduce((best, option) => (
    Math.abs(option - number) < Math.abs(best - number) ? option : best
  ), FOCUS_REP_OPTIONS[0]);
}
