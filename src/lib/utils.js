import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';
export function cn(...inputs) { return twMerge(clsx(inputs)); }
export const localDateStr = (d = new Date()) => new Intl.DateTimeFormat('en-CA').format(d);
export const getLocalWeekday = () => new Intl.DateTimeFormat('en-US',{weekday:'long'}).format(new Date()).toLowerCase();

/** Local Sunday at 00:00, so "This week" resets on Sunday morning. */
export function startOfLocalWeek(date = new Date()) {
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - start.getDay());
  return start;
}
// Compare local calendar days, even across 23/25-hour daylight saving days.
export function logDay(log) {
  const raw = log.completedDate ?? log.completedAt ?? log.createdAt
  const d = raw?.toDate?.() ?? new Date(raw ?? NaN)
  return Number.isFinite(+d) ? Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000 : null
}

export function streakStats(logs = [], now = new Date()) {
  const today = logDay({ completedAt: now })
  const days = [...new Set((logs || []).map(logDay).filter(d => d != null && d <= today))].sort((a,b) => a-b)
  let current = 0, best = 0
  days.forEach((day, i) => {
    current = day === days[i-1] + 1 ? current + 1 : 1
    best = Math.max(best, current)
  })
  return { best, current: days.at(-1) >= today - 1 ? current : 0 }
}

export function calcStreak(logs) {
  return streakStats(logs).current
}
