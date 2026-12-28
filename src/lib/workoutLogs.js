// Shared workout-log shape and validity rules. Every screen reads logs through
// useWorkoutLogs, which normalizes with these helpers so totals cannot diverge.
import { capLoggedCalories } from './workoutCalories.js'

export const MIN_COMPLETED_SECONDS = 10;

/** Accept Firestore Timestamps, serialized Timestamps, Dates, ISO strings and ms. */
export function coerceDate(value) {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (typeof value === 'number') {
    const fromNumber = new Date(value);
    return Number.isNaN(fromNumber.getTime()) ? null : fromNumber;
  }
  if (typeof value === 'object') {
    if (typeof value.toDate === 'function') {
      const fromTimestamp = value.toDate();
      return fromTimestamp instanceof Date && !Number.isNaN(fromTimestamp.getTime()) ? fromTimestamp : null;
    }
    if (Number.isFinite(value.seconds)) {
      const millis = value.seconds * 1000 + Math.floor((value.nanoseconds || 0) / 1_000_000);
      const fromSerialized = new Date(millis);
      return Number.isNaN(fromSerialized.getTime()) ? null : fromSerialized;
    }
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function logTimestamp(log) {
  const date = coerceDate(
    log?.completedDate ?? log?.completedAt ?? log?.createdAt ?? log?.date ?? log?.timestamp,
  );
  return date ? date.getTime() : 0;
}

export function normalizeWorkoutLog(raw = {}) {
  const completedAt = raw.completedAt ?? raw.createdAt ?? raw.date ?? raw.timestamp ?? null;
  const completedDate = coerceDate(completedAt);
  const duration = Number(raw.duration_seconds ?? raw.duration ?? raw.elapsed ?? 0);
  const calories = Number(raw.calories_burned ?? raw.calories ?? 0);
  const safeDuration = Number.isFinite(duration) ? Math.max(0, duration) : 0;
  return {
    ...raw,
    id: raw.id,
    completedAt,
    completedDate,
    duration_seconds: safeDuration,
    // Keep legacy/imported values but stop a pre-fix inflated session from
    // skewing Home and Stats. See capLoggedCalories for the unknown-type rule.
    calories_burned: capLoggedCalories(calories, safeDuration, raw),
  };
}

/** Short fragments are not completed workouts — runs included: a run with
 *  distance but under the minimum duration is still a fragment. (Server XP
 *  applies its own stricter 60s floor on top of this counting rule.) */
export function isValidCompletedWorkout(log) {
  if (!log) return false;
  const duration = Number(log.duration_seconds ?? log.duration ?? log.elapsed ?? 0);
  if (!Number.isFinite(duration)) return false;
  return duration >= MIN_COMPLETED_SECONDS;
}

export function sortWorkoutLogs(logs) {
  return [...logs].sort((a, b) => logTimestamp(b) - logTimestamp(a));
}
