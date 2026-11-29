// Shared workout-log shape and validity rules. Every screen reads logs through
// useWorkoutLogs, which normalizes with these helpers so totals cannot diverge.

const MIN_COMPLETED_SECONDS = 10;

export function normalizeWorkoutLog(raw = {}) {
  const completedAt = raw.completedAt ?? raw.createdAt ?? raw.date ?? raw.timestamp ?? null;
  const completedDate = completedAt?.toDate?.() || new Date(completedAt || 0);
  const duration = Number(raw.duration_seconds ?? raw.duration ?? raw.elapsed ?? 0);
  const calories = Number(raw.calories_burned ?? raw.calories ?? 0);
  return {
    ...raw,
    id: raw.id,
    completedAt,
    completedDate: Number.isNaN(completedDate.getTime()) ? null : completedDate,
    duration_seconds: Number.isFinite(duration) ? Math.max(0, duration) : 0,
    calories_burned: Number.isFinite(calories) ? Math.max(0, calories) : 0,
  };
}

/** Short fragments are not completed workouts. Runs with real distance are valid. */
export function isValidCompletedWorkout(log) {
  if (!log) return false;
  const duration = Number(log.duration_seconds ?? log.duration ?? log.elapsed ?? 0);
  if (!Number.isFinite(duration)) return false;
  if (log.type === 'run' && Number(log.distance ?? 0) > 0) return true;
  return duration >= MIN_COMPLETED_SECONDS;
}

export function sortWorkoutLogs(logs) {
  const time = (log) => log.completedDate?.getTime?.() || new Date(log.completedAt || 0).getTime() || 0;
  return [...logs].sort((a, b) => time(b) - time(a));
}
