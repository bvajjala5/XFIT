import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterWorkoutLogsByRange,
  previousWeekWorkoutLogs,
  recentWorkoutLogs,
  STATS_RANGES,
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

test('Stats range labels are explicit and Sunday-local', () => {
  assert.deepEqual(STATS_RANGES.map((r) => [r.key, r.label]), [
    ['all', 'All time'],
    ['today', 'Today'],
    ['week', 'This week'],
    ['month', 'This month'],
  ]);
});

test('filterWorkoutLogsByRange separates all, today, week and month', () => {
  // Local-time now: Fri Nov 27, 2026, 12:00. Week starts Sun Nov 22.
  const now = new Date(2026, 10, 27, 12, 0, 0).getTime();
  const at = (y, m, d, h = 12) => new Date(y, m, d, h).toISOString();
  const logs = [
    { id: 'old', completedAt: at(2026, 9, 2) },
    { id: 'month', completedAt: at(2026, 10, 3) },
    { id: 'last-week', completedAt: at(2026, 10, 20) },
    { id: 'week', completedAt: at(2026, 10, 23) },
    { id: 'yesterday', completedAt: at(2026, 10, 26) },
    { id: 'today', completedAt: at(2026, 10, 27, 9) },
    { id: 'future', completedAt: at(2026, 10, 28) },
  ];
  const ids = (range) => filterWorkoutLogsByRange(logs, range, now).map((l) => l.id);

  assert.deepEqual(ids('all'), ['old', 'month', 'last-week', 'week', 'yesterday', 'today']);
  assert.deepEqual(ids('today'), ['today']);
  assert.deepEqual(ids('week'), ['week', 'yesterday', 'today']);
  assert.deepEqual(ids('month'), ['month', 'last-week', 'week', 'yesterday', 'today']);
});

test('missing or malformed logs are ignored', () => {
  assert.deepEqual(recentWorkoutLogs(null, 7, NOW), []);
  assert.equal(workoutMinutes([]), 0);
});
