import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampGoalValue,
  defaultProfileGoals,
  getHomeGoals,
  getHomeWeeklyTargets,
  goalCurrent,
  goalsToPersist,
  hydrateProfileGoals,
  isValidGoalValue,
  normalizeGoalValue,
  syncProfileGoalsToLocalStorage,
  withDerivedWeeklyMinutes,
} from './profileGoals.js';

function fakeStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem(key) { return data.has(key) ? data.get(key) : null; },
    setItem(key, value) { data.set(key, String(value)); },
  };
}

test('profile goals hydrate from saved userData without losing history', () => {
  const defaults = defaultProfileGoals();
  assert.equal(defaults.workouts_per_week.current, 3);
  assert.equal(defaults.bedtime.current, '10:30');

  const hydrated = hydrateProfileGoals({
    workouts_per_week: { current: 7, history: [{ value: 5 }] },
    daily_water: 7,
  });
  assert.equal(hydrated.workouts_per_week.current, 7);
  assert.deepEqual(hydrated.workouts_per_week.history, [{ value: 5 }]);
  assert.equal(hydrated.daily_water.current, 7);
  assert.equal(hydrated.daily_protein.current, 150);
});

test('goalCurrent reads both saved goal shapes', () => {
  const goals = {
    workouts_per_week: { current: 5, history: [] },
    daily_water: 7,
    bedtime: { current: '', history: [] },
  };
  assert.equal(goalCurrent(goals, 'workouts_per_week', 3), 5);
  assert.equal(goalCurrent(goals, 'daily_water', 8), 7);
  assert.equal(goalCurrent(goals, 'bedtime', '10:30'), '10:30');
  assert.equal(goalCurrent(goals, 'daily_steps', 10000), 10000);
});

test('goal values validate and fall back to defaults', () => {
  assert.equal(isValidGoalValue('daily_steps', '10000'), true);
  assert.equal(isValidGoalValue('daily_steps', ''), false);
  assert.equal(isValidGoalValue('bedtime', '10:30 PM'), true);
  assert.equal(normalizeGoalValue('daily_calories', '2100'), 2100);
  assert.equal(normalizeGoalValue('daily_calories', 'abc'), 2200);
  assert.equal(normalizeGoalValue('bedtime', '11:00 PM'), '11:00 PM');
  assert.equal(normalizeGoalValue('bedtime', ''), '10:30');
});

test('goal values are clamped to a realistic range', () => {
  assert.equal(clampGoalValue('active_calories', '50000'), 2000);
  assert.equal(clampGoalValue('active_calories', 500), 500);
  assert.equal(clampGoalValue('workouts_per_week', 0), 1);
  assert.equal(clampGoalValue('weekly_minutes', 100000), 10080);
  assert.equal(normalizeGoalValue('active_calories', '50000'), 2000);
});

test('saved goals are clamped when hydrated, not just when edited', () => {
  const goals = hydrateProfileGoals({
    active_calories: { current: 50000 },
    workouts_per_week: { current: 0 },
    daily_steps: { current: -5 },
  });
  assert.equal(goals.active_calories.current, 2000);
  assert.equal(goals.workouts_per_week.current, 1);
  assert.equal(goals.daily_steps.current, 100);
});

test('editing workouts or session length derives weekly minutes', () => {
  const goals = {
    workouts_per_week: { current: 4, history: [] },
    mins_per_session: { current: 30, history: [] },
    weekly_minutes: { current: 30, history: [] },
  };
  const next = withDerivedWeeklyMinutes({
    ...goals,
    workouts_per_week: { current: 5, history: [] },
  });
  assert.equal(next.weekly_minutes.current, 150);
  assert.equal(withDerivedWeeklyMinutes(goals).weekly_minutes.current, 120);
});

test('home goals come from saved goals and ignore corrupt local values', () => {
  const storage = fakeStorage({
    xfit_goals_workouts_per_week: '4',
    xfit_goals_weekly_minutes: '30',
    xfit_goals_weekly_calories: '350000',
    xfit_calories_goal: '50000',
  });
  const goals = {
    workouts_per_week: { current: 4 },
    weekly_minutes: { current: 30 },
    active_calories: { current: 500 },
  };
  assert.deepEqual(getHomeGoals(goals, storage), {
    workouts: 4,
    minutes: 30,
    activeCalories: 500,
  });
  assert.deepEqual(getHomeGoals(null, storage), {
    workouts: 3,
    minutes: 150,
    activeCalories: 500,
  });
});

test('saved daily calorie target is capped before Home multiplies it by 7', () => {
  const storage = fakeStorage({ xfit_calories_goal: '50000' });
  assert.equal(getHomeGoals({ active_calories: { current: 50000 } }, storage).activeCalories, 2000);
});

test('Home weekly targets use saved workouts and minutes, with calories times seven', () => {
  const storage = fakeStorage({ xfit_calories_goal: '500' });
  const goals = {
    workouts_per_week: { current: 4 },
    weekly_minutes: { current: 120 },
    active_calories: { current: 500 },
  };
  assert.deepEqual(getHomeWeeklyTargets(goals, storage), {
    workouts: 4,
    minutes: 120,
    calories: 3500,
  });
  assert.deepEqual(getHomeWeeklyTargets(null, storage), {
    workouts: 3,
    minutes: 150,
    calories: 3500,
  });
});

test('Home derives weekly minutes when an older account has no saved total', () => {
  const goals = {
    workouts_per_week: { current: 4 },
    mins_per_session: { current: 45 },
    active_calories: { current: 400 },
  };
  assert.deepEqual(getHomeWeeklyTargets(goals, fakeStorage()), {
    workouts: 4,
    minutes: 180,
    calories: 2800,
  });
  // An explicitly saved total still wins.
  assert.equal(getHomeWeeklyTargets({ ...goals, weekly_minutes: { current: 120 } }, fakeStorage()).minutes, 120);
});

test('syncing goals updates device-local tracker keys', () => {
  const storage = fakeStorage({
    xfit_nutrition_goals: JSON.stringify({ calories: 2000, protein: 150, carbs: 250, fat: 65 }),
  });
  let dispatched = 0;
  const goals = hydrateProfileGoals({
    daily_water: { current: 7 },
    daily_steps: { current: 12000 },
    workouts_per_week: { current: 7 },
    active_calories: { current: 500 },
    weekly_minutes: { current: 210 },
    mins_per_session: { current: 30 },
    sleep_hours: { current: 8 },
    daily_calories: { current: 2100 },
    daily_protein: { current: 150 },
  });

  syncProfileGoalsToLocalStorage(goals, storage, () => { dispatched += 1; });

  assert.equal(storage.getItem('xfit_water_goal'), '7');
  assert.equal(storage.getItem('xfit_steps_goal'), '12000');
  assert.equal(storage.getItem('xfit_goals_workouts_per_week'), '7');
  assert.equal(storage.getItem('xfit_goals_weekly_calories'), '3500');
  assert.equal(storage.getItem('xfit_calories_goal'), '500');
  assert.equal(storage.getItem('xfit_goals_weekly_minutes'), '210');
  assert.equal(storage.getItem('xfit_goals_mins_per_session'), '30');
  assert.equal(storage.getItem('xfit_sleep_goal'), '8');
  assert.deepEqual(JSON.parse(storage.getItem('xfit_nutrition_goals')), {
    calories: 2100, protein: 150, carbs: 250, fat: 65,
  });
  assert.equal(dispatched, 1);
});

test('setup only persists goals it changed or the account already had', () => {
  const hydrated = hydrateProfileGoals({ daily_calories: { current: 2500 } });
  const goals = goalsToPersist(hydrated, { daily_calories: { current: 2500 } }, new Set(['workouts_per_week']));

  assert.deepEqual(Object.keys(goals).sort(), ['daily_calories', 'workouts_per_week']);
  assert.equal(goals.daily_calories.current, 2500);
  // An untouched default (active_calories 500) is not written, so a device
  // value such as 600 survives the next setup run.
  assert.equal('active_calories' in goals, false);
});

test('brand-new setup keeps the defaults it actually chose', () => {
  const hydrated = hydrateProfileGoals(null);
  // The chosen focus card applies its own defaults before saving.
  hydrated.daily_calories = { ...hydrated.daily_calories, current: 2500 };
  hydrated.daily_protein = { ...hydrated.daily_protein, current: 160 };
  hydrated.workouts_per_week = { ...hydrated.workouts_per_week, current: 4 };
  const touched = new Set(['daily_calories', 'daily_protein', 'workouts_per_week']);
  const goals = goalsToPersist(hydrated, null, touched);

  assert.equal(goals.daily_calories.current, 2500);
  assert.equal(goals.daily_protein.current, 160);
  assert.equal(goals.workouts_per_week.current, 4);
  assert.equal('active_calories' in goals, false);
});
