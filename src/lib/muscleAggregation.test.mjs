import { filterWorkoutLogsByRange } from './workoutInsightFacts.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { aggregateMuscles, BODY_GROUPS } from './muscleAggregation.js';

const DATA = {
  muscles: ['chest', 'triceps', 'quadriceps', 'glutes'],
  exercises: [
    ['bench', 'Bench Press', 'barbell', [0], [1]],
    ['squat', 'Bodyweight Squat', 'body only', [2], [3]],
  ],
};

test('aggregateMuscles counts matched primary and secondary groups once per session', () => {
  const logs = [
    { id: 'a', sets: [{ exercise: 'Bench Press' }, { exercise: 'Bodyweight Squat' }] },
    { id: 'b', sets: [{ exercise: 'Bench Press' }] },
  ];
  const result = aggregateMuscles(logs, DATA);
  const byLabel = Object.fromEntries(result.groups.map((g) => [g.label, g.count]));

  assert.equal(byLabel.Chest, 2);
  assert.equal(byLabel.Arms, 2);
  assert.equal(byLabel.Legs, 1);
  assert.equal(byLabel.Glutes, 1);
  assert.equal(byLabel.Other || 0, 0);
  assert.ok(result.primaryDb.includes('chest'));
  assert.ok(result.secondaryDb.includes('glutes'));
});

test('unmatched exercises are counted as Other, never guessed', () => {
  const result = aggregateMuscles([{ sets: [{ exercise: 'Mystery Movement' }] }], DATA);
  assert.deepEqual(result.groups, [{ label: 'Other', count: 1 }]);
  assert.equal(result.unmatched, 1);
  assert.deepEqual(result.primaryDb, []);
  assert.deepEqual(result.secondaryDb, []);
});

test('empty logs and missing data stay empty', () => {
  assert.deepEqual(aggregateMuscles([], DATA).groups, []);
  assert.deepEqual(aggregateMuscles([{ sets: [{ exercise: 'Bench Press' }] }], null).groups, [
    { label: 'Other', count: 1 },
  ]);
  assert.equal(BODY_GROUPS.includes('Other'), true);
});

test('only dated exercise sets in the selected stats range affect the map', () => {
  const now = new Date(2026, 9, 22, 12).getTime();
  const logs = [
    { completedAt: new Date(2026, 9, 22, 9), sets: [{ exercise: 'Bench Press' }] },
    { completedAt: new Date(2026, 9, 1, 12), sets: [{ exercise: 'Bodyweight Squat' }] },
  ];
  const muscles = range => aggregateMuscles(filterWorkoutLogsByRange(logs, range, now), DATA).primaryDb;
  assert.deepEqual(muscles('week'), ['chest']);
  assert.deepEqual(muscles('month'), ['chest', 'quadriceps']);
});
