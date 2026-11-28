import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanInsightText } from './aiInsightText.js';

test('insight text keeps one short sentence', () => {
  assert.equal(
    cleanInsightText('  **You’re two sessions from your weekly goal.** Keep it going!  ', 'fallback'),
    'You’re two sessions from your weekly goal.',
  );
});

test('insight text removes code fences and labels', () => {
  assert.equal(
    cleanInsightText('```Coach: A short upper-body session fits your week.```', 'fallback'),
    'A short upper-body session fits your week.',
  );
});

test('insight text falls back when the model returns nothing usable', () => {
  assert.equal(cleanInsightText('   ', 'Keep training steady.'), 'Keep training steady.');
  assert.equal(cleanInsightText(null, 'Keep training steady.'), 'Keep training steady.');
});
