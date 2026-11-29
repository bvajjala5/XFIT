import test from 'node:test';
import assert from 'node:assert/strict';
import {
  previousWeekWorkoutLogs,
  recentWorkoutLogs,
  thisWeekWorkoutLogs,
  workoutMinutes,
} from './workoutInsightFacts.js';
import { startOfLocalWeek } from './utils.js';

const NOW = new Date('2026-11-28T12:00:00Z').getTime();

test('recent logs use a fixed seven-day window', () => {
  const logs = [
    { id: 'fresh', completedAt: new Date(NOW - 2 * 86400000).toISOString(), duration_seconds: 1200 },
    { id: 'old', completedAt: new Date(NOW - 10 * 86400000).toISOString(), duration_seconds: 3600 },
  ];
  assert.deepEqual(recentWorkoutLogs(logs, 7, NOW).map((log) => log.id), ['fresh']);
  assert.equal(workoutMinutes(recentWorkoutLogs(logs, 7, NOW)), 20);
});

test('this week starts on Sunday, not seven days back', () => {
  const weekStart = startOfLocalWeek(new Date(NOW)).getTime();
  const logs = [
    { id: 'last-week', completedAt: new Date(weekStart - 1000).toISOString(), duration_seconds: 600 },
    { id: 'this-week', completedAt: new Date(weekStart + 1000).toISOString(), duration_seconds: 600 },
  ];
  assert.deepEqual(thisWeekWorkoutLogs(logs, NOW).map((log) => log.id), ['this-week']);
});

test('previous week ends at this Sunday', () => {
  const weekStart = startOfLocalWeek(new Date(NOW)).getTime();
  const logs = [
    { id: 'previous', completedAt: new Date(weekStart - 1000).toISOString() },
    { id: 'this-week', completedAt: new Date(weekStart + 1000).toISOString() },
  ];
  assert.deepEqual(previousWeekWorkoutLogs(logs, NOW).map((log) => log.id), ['previous']);
});

test('missing or malformed logs are ignored', () => {
  assert.deepEqual(recentWorkoutLogs(null, 7, NOW), []);
  assert.equal(workoutMinutes([]), 0);
});
