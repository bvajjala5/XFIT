import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampGoalValue,
  defaultProfileGoals,
  getHomeGoals,
  getHomeWeeklyTargets,
  goalCurrent,
  goalsToPersist,
  onboardingGoals,
  hydrateProfileGoals,
  isValidGoalValue,
  normalizeGoalValue,
  nutritionTargets,
  profileActiveCalories,
  resolveActiveCalorieGoal,
  withDerivedWeeklyMinutes,
} from './profileGoals.js';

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

test('home goals come from the active profile, not the old device mirror', () => {
  const goals = {
    workouts_per_week: { current: 4 },
    weekly_minutes: { current: 30 },
    active_calories: { current: 450, history: [{ value: 450 }] },
  };
  assert.deepEqual(getHomeGoals(goals), {
    workouts: 4,
    minutes: 30,
    activeCalories: 450,
  });
  assert.deepEqual(getHomeGoals(null), {
    workouts: 3,
    minutes: 150,
    activeCalories: 775,
  });
});

test('saved daily calorie target is capped before Home multiplies it by 7', () => {
  assert.equal(getHomeGoals({ active_calories: { current: 50000 } }).activeCalories, 2000);
});

test('Home weekly targets use saved workouts/minutes and an achievable logged-workout calorie goal', () => {
  const goals = {
    workouts_per_week: { current: 4 },
    weekly_minutes: { current: 120 },
    active_calories: { current: 450, history: [{ value: 450 }] },
  };
  // Weekly calories are based on planned training minutes (what the app logs),
  // not daily active calories * 7 (which includes burn outside the app).
  assert.deepEqual(getHomeWeeklyTargets(goals), {
    workouts: 4,
    minutes: 120,
    calories: 950,
  });
  // With no saved goals, the default weekly target is still training-based.
  assert.deepEqual(getHomeWeeklyTargets(null), {
    workouts: 3,
    minutes: 150,
    calories: 1200,
  });
});

test('Home derives weekly minutes when an older account has no saved total', () => {
  const goals = {
    workouts_per_week: { current: 4 },
    mins_per_session: { current: 45 },
    active_calories: { current: 400, history: [{ value: 400 }] },
  };
  assert.deepEqual(getHomeWeeklyTargets(goals), {
    workouts: 4,
    minutes: 180,
    calories: 1450,
  });
  // An explicitly saved total still wins.
  assert.equal(getHomeWeeklyTargets({ ...goals, weekly_minutes: { current: 120 } }).minutes, 120);
});

test('the active-calorie default follows the profile instead of a flat 500', () => {
  const average = profileActiveCalories({});
  assert.notEqual(average, 500);
  assert.ok(average >= 250 && average <= 1400);
  // A heavier, higher-volume profile burns more than a light, low-volume profile.
  const heavy = profileActiveCalories({
    fitness_goal: 'lose_weight',
    weight_kg: 95,
    age: 32,
    goals: { workouts_per_week: { current: 5 }, mins_per_session: { current: 45 }, weekly_minutes: { current: 225 } },
  });
  const light = profileActiveCalories({
    fitness_goal: 'flexibility',
    weight_kg: 55,
    age: 32,
    goals: { workouts_per_week: { current: 2 }, mins_per_session: { current: 15 }, weekly_minutes: { current: 30 } },
  });
  assert.ok(heavy > light);
  assert.ok(heavy <= 1400 && light >= 250);
});

test('younger users get a conservative calorie goal', () => {
  const teen = profileActiveCalories({ fitness_goal: 'lose_weight', age: 15, weight_kg: 60 });
  const adult = profileActiveCalories({ fitness_goal: 'lose_weight', age: 30, weight_kg: 60 });
  assert.ok(teen < adult);
  assert.ok(teen <= 600);
  const younger = profileActiveCalories({ fitness_goal: 'lose_weight', age: 13, weight_kg: 45 });
  assert.ok(younger >= 200 && younger <= 600);
});

test('an explicitly saved calorie goal is preserved and a legacy default is replaced', () => {
  // Edited value (history recorded) wins over the profile.
  assert.equal(
    resolveActiveCalorieGoal({ active_calories: { current: 650, history: [{ value: 650 }] } }, { fitness_goal: 'lose_weight' }),
    650,
  );
  // A value somebody typed but that never got history is also kept.
  assert.equal(resolveActiveCalorieGoal({ active_calories: { current: 600 } }, {}), 600);
  // The untouched 500 default every older account was created with is treated
  // as unset, so the profile-derived goal applies.
  assert.equal(
    resolveActiveCalorieGoal({ active_calories: { current: 500, history: [] } }, { fitness_goal: 'lose_weight', weight_kg: 90 }),
    profileActiveCalories({ fitness_goal: 'lose_weight', weight_kg: 90 }),
  );
  assert.notEqual(resolveActiveCalorieGoal({ active_calories: { current: 500 } }, {}), 500);
});

test('switching profiles ignores previous weekly, water and nutrition targets', () => {
  const alice = { daily_water: 10, daily_calories: 2300, daily_protein: { current: 120 }, workouts_per_week: 4, mins_per_session: 40 };
  assert.equal(getHomeWeeklyTargets(alice).minutes, 160);
  assert.equal(getHomeWeeklyTargets({}).minutes, 150);
  assert.equal(hydrateProfileGoals(alice).daily_water.current, 10);
  assert.equal(hydrateProfileGoals(null).daily_water.current, 8);
  assert.deepEqual(nutritionTargets(alice), { calories: 2300, protein: 120, carbs: 250, fat: 65 });
  const defaults = nutritionTargets(null);
  assert.equal(defaults.protein, 150);
  assert.ok(defaults.calories >= 1400 && defaults.calories <= 3200);
  assert.notEqual(defaults.calories, 2300);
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

test('onboarding uses the final schedule and preserves explicit goals and history', () => {
  const profile = { fitness_goal: 'build_muscle', age: 34 };
  const schedule = withDerivedWeeklyMinutes({
    ...hydrateProfileGoals(null), workouts_per_week: { current: 4 }, mins_per_session: { current: 40 },
  });
  const saved = onboardingGoals(schedule, profile, []);
  assert.equal(saved.weekly_minutes.current, 160);
  assert.equal(saved.active_calories.current, profileActiveCalories({ ...profile, goals: schedule }));
  // Weekly calories target is based on planned training minutes (achievable from logged workouts).
  assert.equal(getHomeWeeklyTargets(saved, profile).calories, 1275);
  assert.ok(profileActiveCalories(profile) > profileActiveCalories({ fitness_goal: 'flexibility' }));
  assert.notEqual(profileActiveCalories(profile), saved.active_calories.current);
  for (const entry of [500, { current: 620 }, { current: 500, history: [{ value: 425 }] }]) {
    const prior = { ...profile, goals: { active_calories: entry } };
    const again = onboardingGoals(schedule, prior, []);
    assert.deepEqual(again.active_calories, entry);
    assert.equal(resolveActiveCalorieGoal(again, prior), entry.current ?? entry);
  }
});
