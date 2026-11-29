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
  assert.equal(isValidCompletedWorkout(normalizeWorkoutLog({ type: 'run', distance: 2.4, elapsed: 8 })), true);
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
