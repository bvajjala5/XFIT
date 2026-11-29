// Pure helpers for the optional weekly-plan auto-adjust card. No writes happen
// here: the caller decides whether to apply the proposed move.

import { DAYS } from '@/data/splits';
import { getHomeGoals } from '@/lib/profileGoals';
import { logTimestamp } from '@/lib/workoutLogs';
import { thisWeekWorkoutLogs, workoutMinutes } from '@/lib/workoutInsightFacts';

// Schedule keys stay Mon–Sun; the suggestion window rotates to Sun–Sat so it
// matches Home's "This week" reset.
const WEEK_ORDER = [...DAYS.slice(6), ...DAYS.slice(0, 6)];

const dayIndex = (key) => WEEK_ORDER.findIndex(([dayKey]) => dayKey === key);

function sameWorkout(log, entry) {
  const logId = log?.workout_id || log?.workoutId;
  if (logId && entry?.workout_id) return String(logId) === String(entry.workout_id);
  const a = String(log?.workout_title || log?.workoutTitle || '').trim().toLowerCase();
  const b = String(entry?.workout_title || entry?.label || '').trim().toLowerCase();
  return Boolean(a && b && a === b);
}

/** Find one missed session and one free later day in the current Sun–Sat week. */
export function buildWeeklyAdjustSuggestion({ schedule = {}, logs = [], goals = {}, todayKey = '', nowMs = Date.now() } = {}) {
  const todayIndex = dayIndex(todayKey);
  if (todayIndex < 0 || todayIndex >= WEEK_ORDER.length) return null;

  const weekLogs = thisWeekWorkoutLogs(logs, nowMs);
  const weekdayKeyFor = (log) => WEEK_ORDER[new Date(logTimestamp(log)).getDay()]?.[0];

  const weeklyGoal = getHomeGoals(
    goals,
    typeof localStorage === 'undefined' ? null : localStorage,
  ).workouts;

  const laterDays = WEEK_ORDER.slice(todayIndex + 1)
    .filter(([key]) => !schedule[key] || schedule[key].is_rest_day);
  if (!laterDays.length) return null;

  const missed = WEEK_ORDER.slice(0, todayIndex).find(([key]) => {
    const entry = schedule[key];
    if (!entry || entry.is_rest_day || !entry.workout_id) return false;
    return !weekLogs.some((log) => weekdayKeyFor(log) === key && sameWorkout(log, entry));
  });
  if (!missed) return null;

  const [missedKey, , missedLabel] = missed;
  const [laterKey, , laterLabel] = laterDays[0];
  const entry = schedule[missedKey];
  const plannedThisWeek = WEEK_ORDER.filter(([key]) => {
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
      period: 'sunday_to_now',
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
