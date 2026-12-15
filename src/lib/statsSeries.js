import { localDateStr, startOfLocalWeek } from './utils.js';

const logDate = (log) => (
  log.completedAt?.toDate ? log.completedAt.toDate() : new Date(log.completedAt || 0)
);

export const fullDayLabel = (date) => date.toLocaleDateString('en', { weekday: 'short', month: 'short', day: 'numeric' });
export const shortDayLabel = (date) => date.toLocaleDateString('en', { month: 'short', day: 'numeric' });
export const fullMonthLabel = (date) => date.toLocaleDateString('en', { month: 'long', year: 'numeric' });
export const shortMonthLabel = (date) => date.toLocaleDateString('en', { month: 'short' });
export const shortWeekLabel = (date) => date.toLocaleDateString('en', { month: 'numeric', day: 'numeric' });

/** Add one workout log to a bucket without mutating the source log. */
function addLog(bucket, log) {
  bucket.workouts += 1;
  bucket.calories += log.calories_burned || 0;
  bucket.minutes += (log.duration_seconds || 0) / 60;
}

/**
 * Daily buckets from `from` through `now`. Iterating with setDate keeps the
 * calendar day correct across daylight-saving changes, and starting at the
 * range boundary means the chart matches the same logs the tiles count.
 */
export function buildDailyData(logs, from, now = new Date()) {
  const start = new Date(from);
  start.setHours(12, 0, 0, 0);
  const end = new Date(now);
  end.setHours(12, 0, 0, 0);

  const buckets = new Map();
  logs.forEach((log) => {
    const date = logDate(log);
    if (Number.isNaN(date.getTime())) return;
    const key = localDateStr(date);
    const bucket = buckets.get(key) || { workouts: 0, calories: 0, minutes: 0 };
    addLog(bucket, log);
    buckets.set(key, bucket);
  });

  const data = [];
  const cursor = new Date(start);
  while (cursor <= end) {
    const key = localDateStr(cursor);
    const bucket = buckets.get(key) || { workouts: 0, calories: 0, minutes: 0 };
    data.push({
      date: key,
      label: shortDayLabel(cursor),
      fullLabel: fullDayLabel(cursor),
      workouts: bucket.workouts,
      calories: Math.round(bucket.calories),
      minutes: Math.round(bucket.minutes),
    });
    cursor.setDate(cursor.getDate() + 1);
  }
  return data;
}

/** Last 12 calendar months, including empty ones, for the All time view. */
export function buildMonthlyData(logs, now = new Date()) {
  const buckets = new Map();
  for (let i = 11; i >= 0; i -= 1) {
    const month = new Date(now.getFullYear(), now.getMonth() - i, 1);
    buckets.set(`${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}`, {
      date: `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}`,
      label: shortMonthLabel(month),
      fullLabel: fullMonthLabel(month),
      workouts: 0,
      calories: 0,
      minutes: 0,
    });
  }
  logs.forEach((log) => {
    const date = logDate(log);
    if (Number.isNaN(date.getTime())) return;
    const bucket = buckets.get(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`);
    if (!bucket) return;
    addLog(bucket, log);
  });
  return [...buckets.values()].map((bucket) => ({
    ...bucket,
    calories: Math.round(bucket.calories),
    minutes: Math.round(bucket.minutes),
  }));
}

/** Weeks that contain at least one workout, oldest first. */
export function buildWeeklyData(logs) {
  const weeks = {};
  logs.forEach((log) => {
    const raw = logDate(log);
    if (Number.isNaN(raw.getTime())) return;
    const weekStart = startOfLocalWeek(raw);
    const key = localDateStr(weekStart);
    if (!weeks[key]) weeks[key] = { key, workouts: 0, calories: 0, minutes: 0 };
    addLog(weeks[key], log);
  });
  return Object.values(weeks)
    .sort((a, b) => a.key.localeCompare(b.key))
    .map((week) => {
      const date = new Date(`${week.key}T12:00:00`);
      return {
        ...week,
        label: shortWeekLabel(date),
        fullLabel: `Week of ${fullDayLabel(date)}`,
        minutes: Math.round(week.minutes),
        calories: Math.round(week.calories),
      };
    });
}

/**
 * A fixed run of calendar weeks ending with the current one. Empty weeks stay
 * in the series as zero bars so gaps are visible instead of silently closing
 * up, which is what made the old chart understate weeks off.
 */
export function buildRecentWeeks(logs, count = 8, now = new Date()) {
  const thisWeek = startOfLocalWeek(now);
  thisWeek.setHours(12, 0, 0, 0);
  const buckets = new Map();
  for (let i = count - 1; i >= 0; i -= 1) {
    const start = new Date(thisWeek);
    start.setDate(thisWeek.getDate() - i * 7);
    const key = localDateStr(start);
    buckets.set(key, {
      key,
      label: shortWeekLabel(start),
      fullLabel: `Week of ${fullDayLabel(start)}`,
      workouts: 0,
      calories: 0,
      minutes: 0,
    });
  }
  logs.forEach((log) => {
    const raw = logDate(log);
    if (Number.isNaN(raw.getTime())) return;
    const bucket = buckets.get(localDateStr(startOfLocalWeek(raw)));
    if (!bucket) return;
    addLog(bucket, log);
  });
  return [...buckets.values()].map((bucket) => ({
    ...bucket,
    calories: Math.round(bucket.calories),
    minutes: Math.round(bucket.minutes),
  }));
}
