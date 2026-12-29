import test from 'node:test';
import assert from 'node:assert/strict';
import { weekProgress, nextBadge, sessionReward } from './progress.js';
import { streakStats, startOfLocalWeek } from './utils.js';

test('the week starts on Sunday at local midnight', () => {
  const sunday = startOfLocalWeek(new Date(2026, 10, 28, 15, 30)); // Saturday
  assert.equal(sunday.getDay(), 0);
  assert.equal(sunday.getDate(), 22);
  assert.equal(sunday.getHours(), 0);
  assert.equal(sunday.getMinutes(), 0);
});

test('a Sunday stays on the same day', () => {
  const start = startOfLocalWeek(new Date(2026, 10, 22, 23, 59));
  assert.equal(start.getDate(), 22);
  assert.equal(start.getDay(), 0);
});

test('local streaks span clock changes, deduplicate days and keep old bests', () => {
  const now = new Date(2026, 11, 1, 0, 20)
  const logs = Array.from({ length: 100 }, (_, i) => ({ completedAt: new Date(2026, 10, 30-i, 23) }))
  logs.push({}, logs[1], { completedAt: 'bad' }, { completedAt: new Date(2027, 1, 1) })
  assert.deepEqual(streakStats(logs, now), { current: 100, best: 100 })
  assert.deepEqual(streakStats(logs, new Date(2026,11,2)), { current: 0, best: 100 })
})

test('weekly challenges start Sunday, rotate and exclude other weeks and non-run distance', () => {
  const logs = [0,1,2,3,4].map(i => ({
    completedAt: new Date(2026,10,21+i,13), duration_seconds: 900, distance: 2500, type: i === 2 ? 'strength' : 'run',
  }))
  const result = weekProgress(logs, new Date(2026,10,24,16))
  assert.equal(result.dates.length, 3)
  assert.equal(result.quests[0].value, 3)
  assert.equal(result.quests[2].value, 5000)
  const sunday = weekProgress(logs, new Date(2026,10,29))
  assert.equal(sunday.dates.length, 1)
  assert.equal(sunday.quests[0].value, 0)
  assert.notEqual(sunday.quests[3].id, result.quests[3].id)
})

test('next badge reflects nearest goal and a saved session is counted once', () => {
  const logs = Array.from({ length: 9 }, (_, i) => ({ id: i, completedAt: new Date() }))
  assert.equal(nextBadge(logs, 'test').id, 'ten_workouts')
  assert.match(sessionReward(logs, 8, 'test'), /9\/10/)
  assert.equal(nextBadge([], 'test').id, 'first_workout')
})
