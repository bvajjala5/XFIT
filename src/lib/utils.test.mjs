import test from 'node:test';
import assert from 'node:assert/strict';
import { startOfLocalWeek } from './utils.js';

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
