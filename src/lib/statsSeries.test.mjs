import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDailyData,
  buildMonthlyData,
  buildRecentWeeks,
  buildWeeklyData,
} from './statsSeries.js';
import { localDateStr, startOfLocalWeek } from './utils.js';

const atNoon = (year, monthIndex, day) => new Date(year, monthIndex, day, 12, 0, 0, 0);
const log = (date, overrides = {}) => ({
  id: `log-${date.getTime()}`,
  completedAt: date,
  duration_seconds: 1800,
  calories_burned: 200,
  ...overrides,
});

test('daily series fills every calendar day in the range, including empty days', () => {
  const now = atNoon(2026, 11, 14); // Monday
  const from = startOfLocalWeek(now); // Sunday, Dec 13
  const logs = [
    log(atNoon(2026, 11, 13), { calories_burned: 100, duration_seconds: 600 }),
    log(atNoon(2026, 11, 14), { calories_burned: 250, duration_seconds: 1500 }),
    log(atNoon(2026, 11, 14), { calories_burned: 50, duration_seconds: 300 }),
  ];

  const series = buildDailyData(logs, from, now);

  assert.equal(series.length, 2);
  assert.deepEqual(series.map((day) => day.date), ['2026-12-13', '2026-12-14']);
  assert.deepEqual(series.map((day) => day.workouts), [1, 2]);
  assert.deepEqual(series.map((day) => day.calories), [100, 300]);
  assert.deepEqual(series.map((day) => day.minutes), [10, 30]);
});

test('daily series for today is a single bucket', () => {
  const now = atNoon(2026, 11, 14);
  const series = buildDailyData([log(now)], now, now);

  assert.equal(series.length, 1);
  assert.equal(series[0].workouts, 1);
});

test('daily series ignores logs with invalid dates', () => {
  const now = atNoon(2026, 11, 14);
  const from = startOfLocalWeek(now);
  const series = buildDailyData([
    log(now, { completedAt: 'not-a-date' }),
    log(now, { completedAt: null }),
  ], from, now);

  assert.equal(series.reduce((sum, day) => sum + day.workouts, 0), 0);
});

test('monthly series covers the last twelve months and keeps empty months', () => {
  const now = atNoon(2026, 11, 14);
  const series = buildMonthlyData([
    log(atNoon(2026, 11, 2)),
    log(atNoon(2026, 10, 20)),
    log(atNoon(2025, 10, 1)), // older than the window
  ], now);

  assert.equal(series.length, 12);
  assert.equal(series[0].date, '2026-01');
  assert.equal(series[11].date, '2026-12');
  assert.equal(series.at(-1).workouts, 1);
  assert.equal(series.at(-2).workouts, 1);
  assert.equal(series.slice(0, 10).every((month) => month.workouts === 0), true);
});

test('weekly data groups logs by Sunday and only includes active weeks', () => {
  const series = buildWeeklyData([
    log(atNoon(2026, 11, 14)), // Monday of the Dec 13 week
    log(atNoon(2026, 11, 16)), // Wednesday of the same week
    log(atNoon(2026, 10, 20)), // Friday of an earlier week
  ]);

  assert.equal(series.length, 2);
  assert.deepEqual(series.map((week) => week.key), ['2026-11-15', '2026-12-13']);
  assert.deepEqual(series.map((week) => week.workouts), [1, 2]);
});

test('recent weeks always returns a full run ending with the current week', () => {
  const now = atNoon(2026, 11, 14);
  const currentKey = localDateStr(startOfLocalWeek(now));
  const series = buildRecentWeeks([
    log(atNoon(2026, 11, 14)),
    log(atNoon(2026, 10, 20)),
    log(atNoon(2025, 10, 1)), // older than eight weeks
  ], 8, now);

  assert.equal(series.length, 8);
  assert.equal(series.at(-1).key, currentKey);
  assert.equal(series.at(-1).workouts, 1);
  assert.equal(series.filter((week) => week.workouts > 0).length, 2);
  assert.equal(series.reduce((sum, week) => sum + week.workouts, 0), 2);
  assert.deepEqual(
    series.map((week) => week.key),
    [...series.map((week) => week.key)].sort(),
  );
});
