import test from 'node:test';
import assert from 'node:assert/strict';
import { isValidCompletedWorkout, normalizeWorkoutLog, sortWorkoutLogs } from './workoutLogs.js';

test('normalize reads legacy duration and calorie fields', () => {
  const log = normalizeWorkoutLog({
    id: 'a',
    duration: 600,
    calories: 549,
    completedAt: '2026-11-28T10:00:00.000Z',
  });
  assert.equal(log.duration_seconds, 600);
  assert.equal(log.calories_burned, 549);
  assert.equal(log.completedDate.toISOString(), '2026-11-28T10:00:00.000Z');
});

test('short sessions are not completed workouts', () => {
  assert.equal(isValidCompletedWorkout(normalizeWorkoutLog({ duration_seconds: 0 })), false);
  assert.equal(isValidCompletedWorkout(normalizeWorkoutLog({ duration_seconds: 8 })), false);
  assert.equal(isValidCompletedWorkout(normalizeWorkoutLog({ duration_seconds: 45 })), true);
  // Runs obey the same floor: distance alone no longer rescues a fragment.
  assert.equal(isValidCompletedWorkout(normalizeWorkoutLog({ type: 'run', distance: 2.4, elapsed: 8 })), false);
  assert.equal(isValidCompletedWorkout(normalizeWorkoutLog({ type: 'run', distance: 2.4, elapsed: 9 })), false);
  assert.equal(isValidCompletedWorkout(normalizeWorkoutLog({ type: 'run', distance: 2.4, elapsed: 10 })), true);
  assert.equal(isValidCompletedWorkout(normalizeWorkoutLog({ type: 'run', elapsed: 30 })), true);
});

test('normalize caps a pre-fix inflated one-minute core session', () => {
  const log = normalizeWorkoutLog({
    id: 'inflated',
    duration_seconds: 71,
    calories_burned: 208,
    workout_type: 'strength',
    workout_category: 'core',
  });
  assert.equal(log.duration_seconds, 71);
  // MET model: ~6.6 cal/min of core work at 75 kg, capped with tolerance.
  assert.equal(log.calories_burned, 11);
});

test('serialized Firestore timestamps keep their original date', () => {
  const log = normalizeWorkoutLog({
    id: 'queued',
    duration: 600,
    completedAt: { seconds: 1764324000, nanoseconds: 0 },
  });
  assert.equal(log.completedDate.toISOString(), '2025-11-28T10:00:00.000Z');
});

test('logs sort newest first', () => {
  const sorted = sortWorkoutLogs([
    normalizeWorkoutLog({ id: 'old', completedAt: '2026-11-20T10:00:00.000Z' }),
    normalizeWorkoutLog({ id: 'new', completedAt: '2026-11-28T10:00:00.000Z' }),
  ]);
  assert.deepEqual(sorted.map((log) => log.id), ['new', 'old']);
});
