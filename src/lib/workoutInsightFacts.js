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
