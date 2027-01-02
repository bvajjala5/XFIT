// XP preview — pure functions, local only (release 1.2.0).
//
// Nothing here is saved. 1.3.0's server ledger must be able to reuse the exact
// same arithmetic, so keep every function deterministic and integer-only.
//
// Permanent rules:
//   - Manual entries earn zero XP, in every section, with no exception.
//   - Heart rate, resting heart rate, SpO2 and weight never earn XP: they are
//     biometrics, not effort, and weight-based rewards are actively harmful.
//   - Only health-sourced (Health Connect) values are eligible.

import { HEALTH_CONNECT_SOURCE } from './healthMetrics.js';

export const XP_PREVIEW_DAILY_CAP = 60;

export const XP_SECTION_CAPS = Object.freeze({
  steps: 20,
  distance: 20,
  calories: 20,
  sleep: 5,
});

export const XP_PREVIEW_NOTE =
  'Synced health values earn XP automatically once you join the leaderboard. Manual entries never do.';

// Non-health XP bonuses awarded by the Worker. Keep these in sync with
// HABITS_XP / WEEKLY_CHALLENGE_XP / GROUP_CHALLENGE_XP in the worker.
export const XP_BONUS_XP = Object.freeze({
  habits: 15,
  weeklyChallenge: 25,
  groupChallenge: 50,
});

export const XP_BONUS_RULES = Object.freeze([
  { key: 'habits', label: 'Daily habits', detail: 'once a day', xp: XP_BONUS_XP.habits },
  { key: 'weeklyChallenge', label: 'Weekly challenge', detail: 'each, once a week', xp: XP_BONUS_XP.weeklyChallenge },
  { key: 'groupChallenge', label: 'Group consistency challenge', detail: 'once per challenge', xp: XP_BONUS_XP.groupChallenge },
]);

function isHealthSourced(source) {
  return source === HEALTH_CONNECT_SOURCE;
}

function finitePositive(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : 0;
}

/** Same level curve as worker/social/xpEngine.js `levelForXp`. */
export function levelForXp(xpTotal) {
  return 1 + Math.floor(Math.sqrt(finitePositive(xpTotal) / 100));
}

/** Total XP, level and progress toward the next level (integers only). */
export function xpLevelProgress(xpTotal) {
  const total = Math.floor(finitePositive(xpTotal));
  const level = levelForXp(total);
  const levelStartXp = 100 * (level - 1) ** 2;
  const nextLevelXp = 100 * level ** 2;
  const span = nextLevelXp - levelStartXp;
  const intoLevel = total - levelStartXp;
  return {
    xpTotal: total,
    level,
    levelStartXp,
    nextLevelXp,
    xpIntoLevel: intoLevel,
    xpForLevel: span,
    xpToNext: Math.max(0, nextLevelXp - total),
    progress: span > 0 ? Math.min(1, Math.max(0, intoLevel / span)) : 0,
  };
}

export const XP_HABIT_ITEMS = Object.freeze([
  { key: 'checkin', label: 'Daily check-in' },
  { key: 'workout', label: 'Workout' },
  { key: 'meal', label: 'Meal logged' },
]);

function buildHabitItems(habits) {
  if (!habits || typeof habits !== 'object') return [];
  const activeSession = habits.activeSession === true;
  return XP_HABIT_ITEMS.map((item) => {
    if (item.key === 'workout' && activeSession) {
      return {
        ...item,
        completed: false,
        inProgress: true,
        state: 'in_progress',
      };
    }
    const completed = habits[item.key] === true;
    return {
      ...item,
      completed,
      inProgress: false,
      state: completed ? 'completed' : 'pending',
    };
  });
}

export function stepsXp({ steps, source } = {}) {
  if (!isHealthSourced(source)) return 0;
  const floor = Math.floor(finitePositive(steps) / 1000);
  return Math.min(XP_SECTION_CAPS.steps, Math.max(0, floor));
}

export function distanceXp({ distanceKm, source } = {}) {
  if (!isHealthSourced(source)) return 0;
  const floor = Math.floor(finitePositive(distanceKm));
  return Math.min(XP_SECTION_CAPS.distance, Math.max(0, floor));
}

export function caloriesXp({ calories, source } = {}) {
  if (!isHealthSourced(source)) return 0;
  const floor = Math.floor(finitePositive(calories) / 50);
  return Math.min(XP_SECTION_CAPS.calories, Math.max(0, floor));
}

export function sleepXp({ hours, source, goalHours = 8 } = {}) {
  if (!isHealthSourced(source)) return 0;
  const slept = finitePositive(hours);
  const goal = finitePositive(goalHours) || 8;
  if (slept <= 0) return 0;
  return Math.abs(slept - goal) <= 1 ? XP_SECTION_CAPS.sleep : 0;
}

/**
 * Build the four-row preview for a healthLogs document.
 *
 * @param {object} options
 * @param {object} options.log           healthLogs/{date} data
 * @param {number} [options.sleepGoalHours]
 */
export function computeXpPreview({
  log = {},
  sleepGoalHours = 8,
  xpTotal = 0,
  habits = null,
} = {}) {
  const sources = log?.sources || {};
  // Legacy documents may carry steps_source instead of sources.steps.
  const sourceFor = (field) =>
    sources[field] ?? (field === 'steps' ? log?.steps_source : undefined);

  const sections = [
    {
      key: 'steps',
      label: 'Steps',
      cap: XP_SECTION_CAPS.steps,
      eligible: isHealthSourced(sourceFor('steps')),
      xp: stepsXp({ steps: log?.steps, source: sourceFor('steps') }),
    },
    {
      key: 'distance',
      label: 'Distance',
      cap: XP_SECTION_CAPS.distance,
      eligible: isHealthSourced(sourceFor('distance_km')),
      xp: distanceXp({
        distanceKm: log?.distance_km,
        source: sourceFor('distance_km'),
      }),
    },
    {
      key: 'calories',
      label: 'Active calories',
      cap: XP_SECTION_CAPS.calories,
      eligible: isHealthSourced(sourceFor('calories_burned')),
      xp: caloriesXp({
        calories: log?.calories_burned,
        source: sourceFor('calories_burned'),
      }),
    },
    {
      key: 'sleep',
      label: 'Sleep consistency',
      cap: XP_SECTION_CAPS.sleep,
      eligible: isHealthSourced(sourceFor('sleep_duration_hours')),
      xp: sleepXp({
        hours: log?.sleep_duration_hours,
        source: sourceFor('sleep_duration_hours'),
        goalHours: sleepGoalHours,
      }),
    },
  ];

  const enrichedSections = sections.map((section) => ({
    ...section,
    completed: section.xp > 0,
    state: section.xp > 0 ? 'completed' : section.eligible ? 'pending' : 'ineligible',
  }));

  const rawTotal = enrichedSections.reduce((sum, section) => sum + section.xp, 0);
  const total = Math.min(XP_PREVIEW_DAILY_CAP, rawTotal);
  const habitItems = buildHabitItems(habits);
  const habitsComplete = habitItems.length > 0 && habitItems.every((item) => item.completed);
  const habitXp = habitsComplete ? XP_BONUS_XP.habits : 0;
  const completedItems = [
    ...enrichedSections
      .filter((section) => section.completed)
      .map((section) => ({
        key: `health:${section.key}`,
        label: section.label,
        xp: section.xp,
        kind: 'health',
      })),
    ...habitItems
      .filter((item) => item.completed)
      .map((item) => ({
        key: `habit:${item.key}`,
        label: item.label,
        xp: 0,
        kind: 'habit',
      })),
  ];

  return {
    sections: enrichedSections,
    rawTotal,
    total,
    cap: XP_PREVIEW_DAILY_CAP,
    capped: rawTotal > XP_PREVIEW_DAILY_CAP,
    bonuses: XP_BONUS_RULES,
    note: XP_PREVIEW_NOTE,
    level: xpLevelProgress(xpTotal),
    totalXp: Math.floor(finitePositive(xpTotal)),
    habits: {
      items: habitItems,
      complete: habitsComplete,
      activeSession: habits?.activeSession === true,
      xp: habitXp,
    },
    completedItems,
  };
}
