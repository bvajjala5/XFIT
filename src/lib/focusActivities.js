// Eligible movements for Focus Mode. Focus Mode uses the on-device camera
// rep counter, so only movements that the pose engine can actually count are
// listed. Free text is intentionally not accepted.
//
// poseMovement must match a key in src/lib/poseCounter.js MOVEMENTS.

export const FOCUS_ACTIVITIES = Object.freeze([
  { key: 'pushups', label: 'Push-ups', defaultReps: 10, poseMovement: 'pushup' },
  { key: 'squats', label: 'Bodyweight squats', defaultReps: 15, poseMovement: 'squat' },
  { key: 'jumping-jacks', label: 'Jumping jacks', defaultReps: 20, poseMovement: 'jacks' },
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

// The native picker resolves protected roles (e.g. the current home app and dialer).
// Never restore a saved package that is absent from that current list.
export function eligibleFocusApps(apps) {
  const reserved = new Set(['com.uttar.fitness', 'com.android.settings', 'com.android.dialer',
    'com.google.android.dialer', 'com.android.emergency', 'com.android.launcher3'])
  return apps.filter(app => app?.packageName && !reserved.has(app.packageName))
}

export function eligibleFocusSelection(saved, apps) {
  const allowed = new Set(eligibleFocusApps(apps).map(app => app.packageName))
  return [...new Set(saved.filter(pkg => allowed.has(pkg)))]
}

export function selectVisibleApps(current, visible, select) {
  const packages = new Set(eligibleFocusApps(visible).map(app => app.packageName))
  return select ? [...new Set([...current, ...packages])] : current.filter(pkg => !packages.has(pkg))
}
