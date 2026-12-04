// Pure-ish helpers for short AI snippets. The clock lives here so render logic
// only receives counts and aggregates, never raw workout payloads.

import { startOfLocalWeek } from './utils.js';
import { coerceDate, normalizeWorkoutLog } from './workoutLogs.js';

function logTime(log) {
  const date = coerceDate(
    log?.completedDate ?? log?.completedAt ?? log?.createdAt ?? log?.date ?? log?.timestamp,
  );
  return date ? date.getTime() : 0;
}

export function recentWorkoutLogs(logs = [], days = 7, nowMs = Date.now()) {
  const cutoff = nowMs - days * 86400000;
  return (Array.isArray(logs) ? logs : []).filter((log) => {
    const time = logTime(log);
    return time >= cutoff;
  });
}

/** Sunday 00:00 local to now — the same window Home calls "This week". */
export function thisWeekWorkoutLogs(logs = [], nowMs = Date.now()) {
  const start = startOfLocalWeek(new Date(nowMs)).getTime();
  return (Array.isArray(logs) ? logs : []).filter((log) => {
    const time = logTime(log);
    return time >= start && time <= nowMs;
  });
}

export function previousWeekWorkoutLogs(logs = [], nowMs = Date.now()) {
  const start = startOfLocalWeek(new Date(nowMs));
  const previousStart = new Date(start);
  previousStart.setDate(previousStart.getDate() - 7);
  return (Array.isArray(logs) ? logs : []).filter((log) => {
    const time = logTime(log);
    return time >= previousStart.getTime() && time < start.getTime();
  });
}

export function workoutMinutes(logs = []) {
  return Math.round((Array.isArray(logs) ? logs : [])
    .reduce((sum, log) => sum + normalizeWorkoutLog(log).duration_seconds, 0) / 60);
}

/** Explicit windows used by the Stats range filter. */
export const STATS_RANGES = Object.freeze([
  { key: 'all', label: 'All time' },
  { key: 'today', label: 'Today' },
  { key: 'week', label: 'This week' },
  { key: 'month', label: 'This month' },
]);

/**
 * Filter workout logs for the Stats view.
 * `week` is Sunday-local to now, matching Home's "This week". `all` means every
 * valid log up to now, not a rolling 365-day window.
 */
export function filterWorkoutLogsByRange(logs = [], range = 'month', nowMs = Date.now()) {
  const list = Array.isArray(logs) ? logs : [];
  const now = new Date(nowMs);
  let start = 0;

  if (range === 'today') {
    start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  } else if (range === 'week') {
    start = startOfLocalWeek(now).getTime();
  } else if (range === 'month') {
    start = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  }

  return list.filter((log) => {
    const time = logTime(log);
    return time > 0 && time <= nowMs && time >= start;
  });
}
