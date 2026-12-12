const test = require('node:test');
const assert = require('node:assert/strict');
const engine = require('../src/xpEngine.js');

test('full workout at target duration earns base XP', () => {
  const result = engine.computeWorkoutXp({
    duration_seconds: 600,
    target_seconds: 600,
    planned_sets: 10,
    sets: Array.from({ length: 10 }, () => ({})),
    workout_type: 'strength',
  });
  assert.equal(result.xp, 20);
});

test('partial workout scales by duration and sets ratios', () => {
  const result = engine.computeWorkoutXp({
    duration_seconds: 300,
    target_seconds: 600,
    planned_sets: 10,
    sets: Array.from({ length: 5 }, () => ({})),
  });
  assert.equal(result.xp, 10);
});

test('sets shortfall caps the duration ratio (anti-forgery)', () => {
  const result = engine.computeWorkoutXp({
    duration_seconds: 600,
    target_seconds: 600,
    planned_sets: 10,
    sets: Array.from({ length: 3 }, () => ({})),
  });
  assert.equal(result.xp, 6);
});

test('short, future, overlong, and targetless logs earn nothing', () => {
  assert.equal(engine.computeWorkoutXp({ duration_seconds: 30, target_seconds: 600 }).xp, 0);
  assert.equal(
    engine.computeWorkoutXp({
      duration_seconds: 600,
      target_seconds: 600,
      completedAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    }).xp,
    0,
  );
  assert.equal(engine.computeWorkoutXp({ duration_seconds: 5 * 3600, target_seconds: 600 }).xp, 0);
  assert.equal(engine.computeWorkoutXp({ duration_seconds: 600 }).reason, 'no_target');
});

test('runs award by minutes, imports halved', () => {
  assert.equal(engine.computeWorkoutXp({ type: 'run', distance: 5, duration_seconds: 1500 }).xp, 20);
  assert.equal(engine.computeWorkoutXp({ type: 'run', distance: 5, duration_seconds: 750 }).xp, 12);
  assert.equal(
    engine.computeWorkoutXp({ type: 'run', distance: 5, duration_seconds: 1500, source: 'import' }).xp,
    10,
  );
  assert.equal(engine.computeWorkoutXp({ type: 'run', distance: 0, duration_seconds: 1500 }).xp, 0);
});

test('health delta awards only the increment since last sync', () => {
  const log = { steps: 5000, sources: { steps: 'health_connect' } };
  const first = engine.computeHealthDelta({ log });
  assert.deepEqual(first.events.map((e) => [e.section, e.xp]), [['steps', 5]]);
  assert.equal(first.tracker.stepsAwardedTo, 5000);

  const replay = engine.computeHealthDelta({ tracker: first.tracker, log });
  assert.equal(replay.events.length, 0);

  const more = engine.computeHealthDelta({
    tracker: first.tracker,
    log: { steps: 12500, sources: { steps: 'health_connect' } },
  });
  assert.deepEqual(more.events.map((e) => [e.section, e.xp]), [['steps', 7]]);
});

test('manual health values never advance the tracker or award', () => {
  const result = engine.computeHealthDelta({
    log: { steps: 20000, sources: { steps: 'manual' } },
  });
  assert.equal(result.events.length, 0);
  assert.equal(result.tracker.stepsAwardedTo, 0);
});

test('sleep awards once when the goal is met', () => {
  const log = { sleep_duration_hours: 8, sources: { sleep_duration_hours: 'health_connect' } };
  const first = engine.computeHealthDelta({ log });
  assert.deepEqual(first.events.map((e) => [e.section, e.xp]), [['sleep', 5]]);
  const again = engine.computeHealthDelta({ tracker: first.tracker, log });
  assert.equal(again.events.length, 0);
});

test('levels, streaks, and week keys', () => {
  assert.equal(engine.levelForXp(0), 1);
  assert.equal(engine.levelForXp(100), 2);
  assert.equal(engine.levelForXp(400), 3);
  assert.equal(engine.weekKeyForDateKey('2026-12-12'), '2026-12-07'); // Saturday -> Monday
  assert.equal(engine.weekKeyForDateKey('2026-12-07'), '2026-12-07'); // Monday stays
  assert.equal(engine.nextStreakDays({ streakDays: 3, lastXpDate: '2026-12-11' }, '2026-12-12'), 4);
  assert.equal(engine.nextStreakDays({ streakDays: 3, lastXpDate: '2026-12-09' }, '2026-12-12'), 1);
  assert.deepEqual(
    engine.applyWeeklyXp({ weekKey: '2026-12-07', weekXp: 40 }, 10, '2026-12-12'),
    { weekKey: '2026-12-07', weekXp: 50 },
  );
  assert.deepEqual(
    engine.applyWeeklyXp({ weekKey: '2026-12-07', weekXp: 40 }, 10, '2026-12-14'),
    { weekKey: '2026-12-14', weekXp: 10 },
  );
  assert.equal(engine.leagueForWeeklyXp(310), 'Diamond');
  assert.equal(engine.leagueForWeeklyXp(0), 'Bronze');
});
