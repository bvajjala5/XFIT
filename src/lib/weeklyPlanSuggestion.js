// Pure helpers for the optional weekly-plan auto-adjust card. No writes happen
// here: the caller decides whether to apply the proposed move.

import { DAYS } from '@/data/splits';
import { goalCurrent } from '@/lib/profileGoals';
import { recentWorkoutLogs, workoutMinutes } from '@/lib/workoutInsightFacts';

const dayIndex = (key) => DAYS.findIndex(([dayKey]) => dayKey === key);

function logTime(log) {
  return new Date(log?.completedAt?.toDate?.() || log?.completedAt || 0).getTime() || 0;
}

function sameWorkout(log, entry) {
  const logId = log?.workout_id || log?.workoutId;
  if (logId && entry?.workout_id) return String(logId) === String(entry.workout_id);
  const a = String(log?.workout_title || log?.workoutTitle || '').trim().toLowerCase();
  const b = String(entry?.workout_title || entry?.label || '').trim().toLowerCase();
  return Boolean(a && b && a === b);
}

function savedGoalValue(key, fallback) {
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(key);
    return raw === null ? fallback : raw;
  } catch {
    return fallback;
  }
}

/** Find one missed session and one free later day in the current Mon–Sun week. */
export function buildWeeklyAdjustSuggestion({ schedule = {}, logs = [], goals = {}, todayKey = '', nowMs = Date.now() } = {}) {
  const todayIndex = dayIndex(todayKey);
  if (todayIndex < 1 || todayIndex >= DAYS.length) return null;

  const now = new Date(nowMs);
  const weekStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7)).getTime();
  const weekLogs = recentWorkoutLogs(logs, 7, nowMs).filter((log) => {
    const time = logTime(log);
    return time >= weekStart && time <= nowMs;
  });
  const weekdayKeyFor = (log) => DAYS[(new Date(logTime(log)).getDay() + 6) % 7]?.[0];

  const weeklyGoal = Math.max(1, Math.round(Number(goalCurrent(
    goals,
    'workouts_per_week',
    savedGoalValue('xfit_goals_workouts_per_week', 3),
  )) || 3));

  const laterDays = DAYS.slice(todayIndex + 1)
    .filter(([key]) => !schedule[key] || schedule[key].is_rest_day);
  if (!laterDays.length) return null;

  const missed = DAYS.slice(0, todayIndex).find(([key]) => {
    const entry = schedule[key];
    if (!entry || entry.is_rest_day || !entry.workout_id) return false;
    return !weekLogs.some((log) => weekdayKeyFor(log) === key && sameWorkout(log, entry));
  });
  if (!missed) return null;

  const [missedKey, , missedLabel] = missed;
  const [laterKey, , laterLabel] = laterDays[0];
  const entry = schedule[missedKey];
  const plannedThisWeek = DAYS.filter(([key]) => {
    const day = schedule[key];
    return day && !day.is_rest_day && day.workout_id;
  }).length;

  return {
    key: `${missedKey}:${laterKey}:${entry.workout_id || ''}`,
    missedDayKey: missedKey,
    moveToDayKey: laterKey,
    entry,
    facts: {
      // Counts only — day names stay in the UI copy and never enter the prompt.
      missedDaysAgo: todayIndex - dayIndex(missedKey),
      moveToDaysAhead: dayIndex(laterKey) - todayIndex,
      plannedWorkoutsThisWeek: plannedThisWeek,
      loggedWorkoutsThisWeek: weekLogs.length,
      minutesLoggedThisWeek: workoutMinutes(weekLogs),
      weeklyWorkoutGoal: weeklyGoal,
      freeDaysLaterThisWeek: laterDays.length,
    },
    fallback: `You missed ${missedLabel}'s session. ${laterLabel} is free — move it there when you're ready.`,
  };
}
