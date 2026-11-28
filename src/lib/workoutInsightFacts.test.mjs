import test from 'node:test';
import assert from 'node:assert/strict';
import { recentWorkoutLogs, workoutMinutes } from './workoutInsightFacts.js';

const NOW = new Date('2026-11-28T12:00:00Z').getTime();

test('recent logs use a fixed seven-day window', () => {
  const logs = [
    { id: 'fresh', completedAt: new Date(NOW - 2 * 86400000).toISOString(), duration_seconds: 1200 },
    { id: 'old', completedAt: new Date(NOW - 10 * 86400000).toISOString(), duration_seconds: 3600 },
  ];
  assert.deepEqual(recentWorkoutLogs(logs, 7, NOW).map((log) => log.id), ['fresh']);
  assert.equal(workoutMinutes(recentWorkoutLogs(logs, 7, NOW)), 20);
});

test('missing or malformed logs are ignored', () => {
  assert.deepEqual(recentWorkoutLogs(null, 7, NOW), []);
  assert.equal(workoutMinutes([]), 0);
});
