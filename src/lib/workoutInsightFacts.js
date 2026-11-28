// Pure-ish helpers for short AI snippets. The clock lives here so render logic
// only receives counts and aggregates, never raw workout payloads.

function logTime(log) {
  return new Date(log?.completedAt?.toDate?.() || log?.completedAt || 0).getTime() || 0;
}

export function recentWorkoutLogs(logs = [], days = 7, nowMs = Date.now()) {
  const cutoff = nowMs - days * 86400000;
  return (Array.isArray(logs) ? logs : []).filter((log) => {
    const time = logTime(log);
    return time >= cutoff;
  });
}

export function workoutMinutes(logs = []) {
  return Math.round((Array.isArray(logs) ? logs : [])
    .reduce((sum, log) => sum + (log?.duration_seconds || 0), 0) / 60);
}
