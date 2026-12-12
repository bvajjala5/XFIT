// Parity guard: the server XP engine (functions/src/xpEngine.js) must
// produce exactly the web preview arithmetic (src/lib/xpPreview.js) for
// health sections. If these drift, leaderboard XP would differ from the
// preview users already see. Workout XP exists only server-side.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import {
  stepsXp,
  distanceXp,
  caloriesXp,
  sleepXp,
} from './xpPreview.js';

const require = createRequire(import.meta.url);
const engine = require('../../functions/src/xpEngine.js');
const HEALTH = 'health_connect';

test('steps parity across ranges and caps', () => {
  for (const steps of [0, 1, 999, 1000, 5500, 19999, 20000, 250000]) {
    assert.equal(
      engine.stepsXpTotal(steps),
      stepsXp({ steps, source: HEALTH }),
      `steps=${steps}`,
    );
  }
  assert.equal(stepsXp({ steps: 5000, source: 'manual' }), 0);
});

test('distance and calories parity', () => {
  for (const km of [0, 0.5, 1.9, 5, 21, 100]) {
    assert.equal(engine.distanceXpTotal(km), distanceXp({ distanceKm: km, source: HEALTH }));
  }
  for (const kcal of [0, 49, 50, 275, 1000, 5000]) {
    assert.equal(engine.caloriesXpTotal(kcal), caloriesXp({ calories: kcal, source: HEALTH }));
  }
});

test('sleep parity including goal tolerance', () => {
  for (const hours of [0, 4, 6.9, 7, 8, 9, 9.1, 12]) {
    assert.equal(engine.sleepXpTotal(hours), sleepXp({ hours, source: HEALTH }));
  }
  for (const goal of [6, 7.5, 9]) {
    assert.equal(
      engine.sleepXpTotal(8, goal),
      sleepXp({ hours: 8, source: HEALTH, goalHours: goal }),
    );
  }
});
