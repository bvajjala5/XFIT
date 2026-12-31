import test from 'node:test';
import assert from 'node:assert/strict';
import { localTzOffsetMinutes } from './tzOffset.js';

// getTimezoneOffset() is minutes *west* of UTC; the worker expects east.
function fakeDate(minutesWest) {
  return { getTimezoneOffset: () => minutesWest };
}

test('the offset is reported in minutes east of UTC', () => {
  assert.equal(localTzOffsetMinutes(fakeDate(-330)), 330); // India
  assert.equal(localTzOffsetMinutes(fakeDate(300)), -300); // New York (EST)
  assert.equal(localTzOffsetMinutes(fakeDate(-345)), 345); // Nepal, +5:45
  assert.equal(localTzOffsetMinutes(fakeDate(0)), 0); // UTC
  // Fractional offsets are truncated toward zero, never rounded up a minute.
  assert.equal(localTzOffsetMinutes(fakeDate(-330.7)), 330);
});

test('a broken clock reports UTC instead of NaN', () => {
  assert.equal(localTzOffsetMinutes({}), 0);
  assert.equal(localTzOffsetMinutes({ getTimezoneOffset: () => NaN }), 0);
  assert.equal(localTzOffsetMinutes(null), 0);
});

test('the real clock matches Date.getTimezoneOffset', () => {
  const now = new Date();
  // UTC returns -0 from negating 0; normalize so both 0 and -0 compare equal.
  assert.equal(localTzOffsetMinutes(now), -Math.trunc(now.getTimezoneOffset()) || 0);
});
