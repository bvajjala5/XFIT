import test from 'node:test';
import assert from 'node:assert/strict';
import {
  XP_BONUS_RULES,
  XP_BONUS_XP,
  XP_PREVIEW_DAILY_CAP,
  XP_PREVIEW_NOTE,
  XP_SECTION_CAPS,
  caloriesXp,
  computeXpPreview,
  distanceXp,
  sleepXp,
  stepsXp,
} from './xpPreview.js';

const HC = 'health_connect';
const MANUAL = 'manual';

test('per-section caps match the plan', () => {
  assert.equal(XP_SECTION_CAPS.steps, 20);
  assert.equal(XP_SECTION_CAPS.distance, 20);
  assert.equal(XP_SECTION_CAPS.calories, 20);
  assert.equal(XP_SECTION_CAPS.sleep, 5);
  assert.equal(XP_PREVIEW_DAILY_CAP, 60);
});

test('steps: one XP per 1,000, capped at 20, manual earns nothing', () => {
  assert.equal(stepsXp({ steps: 10500, source: HC }), 10);
  assert.equal(stepsXp({ steps: 999, source: HC }), 0);
  assert.equal(stepsXp({ steps: 25000, source: HC }), 20);
  assert.equal(stepsXp({ steps: 10500, source: MANUAL }), 0);
  assert.equal(stepsXp({ steps: 10500 }), 0);
});

test('distance: one XP per km, capped at 20', () => {
  assert.equal(distanceXp({ distanceKm: 3.7, source: HC }), 3);
  assert.equal(distanceXp({ distanceKm: 25.2, source: HC }), 20);
  assert.equal(distanceXp({ distanceKm: 3.7, source: MANUAL }), 0);
});

test('calories: one XP per 50 kcal, capped at 20', () => {
  assert.equal(caloriesXp({ calories: 500, source: HC }), 10);
  assert.equal(caloriesXp({ calories: 1250, source: HC }), 20);
  assert.equal(caloriesXp({ calories: 500, source: MANUAL }), 0);
});

test('sleep consistency: 5 XP only within an hour of the goal', () => {
  assert.equal(sleepXp({ hours: 8, source: HC, goalHours: 8 }), 5);
  assert.equal(sleepXp({ hours: 7.5, source: HC, goalHours: 8 }), 5);
  assert.equal(sleepXp({ hours: 9, source: HC, goalHours: 8 }), 5);
  assert.equal(sleepXp({ hours: 6.9, source: HC, goalHours: 8 }), 0);
  assert.equal(sleepXp({ hours: 8, source: MANUAL, goalHours: 8 }), 0);
  assert.equal(sleepXp({ hours: 0, source: HC, goalHours: 8 }), 0);
});

test('total is capped at 60 and reports that it capped', () => {
  const preview = computeXpPreview({
    log: {
      steps: 25000,
      distance_km: 25,
      calories_burned: 1300,
      sleep_duration_hours: 8,
      sources: {
        steps: HC,
        distance_km: HC,
        calories_burned: HC,
        sleep_duration_hours: HC,
      },
    },
    sleepGoalHours: 8,
  });
  assert.equal(preview.rawTotal, 65);
  assert.equal(preview.total, 60);
  assert.equal(preview.capped, true);
});

test('manual sources zero every section', () => {
  const preview = computeXpPreview({
    log: {
      steps: 12000,
      distance_km: 6,
      calories_burned: 600,
      sleep_duration_hours: 8,
      sources: {
        steps: MANUAL,
        distance_km: MANUAL,
        calories_burned: MANUAL,
        sleep_duration_hours: MANUAL,
      },
    },
  });
  assert.equal(preview.total, 0);
  assert.ok(preview.sections.every((section) => section.xp === 0));
  assert.ok(preview.sections.every((section) => section.eligible === false));
});

test('legacy steps_source is still honoured', () => {
  const preview = computeXpPreview({
    log: { steps: 12000, steps_source: HC },
  });
  assert.equal(preview.sections[0].xp, 12);
});

test('biometrics never earn XP', () => {
  const preview = computeXpPreview({
    log: {
      heart_rate_current: 68,
      heart_rate_resting: 55,
      spo: 98,
      sources: {
        heart_rate_current: HC,
        heart_rate_resting: HC,
        spo: HC,
      },
    },
  });
  assert.equal(preview.total, 0);
});

test('preview is deterministic and integer-only', () => {
  const log = {
    steps: 7345,
    distance_km: 5.49,
    sleep_duration_hours: 7.25,
    sources: {
      steps: HC,
      distance_km: HC,
      sleep_duration_hours: HC,
    },
  };
  const a = computeXpPreview({ log, sleepGoalHours: 8 });
  const b = computeXpPreview({ log, sleepGoalHours: 8 });
  assert.deepEqual(a, b);
  assert.equal(a.total, 7 + 5 + 5);
  assert.ok(a.sections.every((section) => Number.isInteger(section.xp)));
  assert.equal(a.note, XP_PREVIEW_NOTE);
});

test('empty log produces an all-zero preview', () => {
  const preview = computeXpPreview({});
  assert.equal(preview.total, 0);
  assert.equal(preview.capped, false);
  assert.equal(preview.sections.length, 4);
});

test('bonus XP rules list daily habits, weekly challenges and group challenges', () => {
  assert.deepEqual(XP_BONUS_XP, { habits: 15, weeklyChallenge: 25, groupChallenge: 50 });
  assert.deepEqual(
    XP_BONUS_RULES.map((rule) => [rule.key, rule.xp]),
    [['habits', 15], ['weeklyChallenge', 25], ['groupChallenge', 50]],
  );
  assert.deepEqual(computeXpPreview({}).bonuses, XP_BONUS_RULES);
});
