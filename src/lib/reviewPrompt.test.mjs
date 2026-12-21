import test from 'node:test';
import assert from 'node:assert/strict';
import {
  REVIEW_COOLDOWN_MS,
  maybePromptForReview,
  shouldPromptReview,
} from './reviewPrompt.js';

function fakeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    get: (key) => (map.has(key) ? map.get(key) : null),
    set: (key, value) => map.set(key, String(value)),
    map,
  };
}

const NOW = Date.parse('2026-12-21T12:00:00Z');

test('first completion never prompts; second does', async () => {
  const storage = fakeStorage();
  const first = await maybePromptForReview({ storage, nowMs: NOW });
  assert.equal(first.count, 1);
  assert.equal(first.shouldPrompt, false);

  const second = await maybePromptForReview({ storage, nowMs: NOW + 1000 });
  assert.equal(second.count, 2);
  assert.equal(second.shouldPrompt, true);
});

test('cooldown suppresses repeat prompts, then allows again', async () => {
  const storage = fakeStorage({
    xfit_review_workout_count: '5',
    xfit_review_last_prompt_ms: String(NOW),
  });
  const during = await maybePromptForReview({ storage, nowMs: NOW + REVIEW_COOLDOWN_MS - 1 });
  assert.equal(during.shouldPrompt, false);

  const after = await maybePromptForReview({ storage, nowMs: NOW + REVIEW_COOLDOWN_MS });
  assert.equal(after.shouldPrompt, true);
});

test('shouldPromptReview guards corrupt state', () => {
  assert.equal(shouldPromptReview({ count: 1, lastPromptMs: null, nowMs: NOW }), false);
  assert.equal(shouldPromptReview({ count: 3, lastPromptMs: null, nowMs: NOW }), true);
  assert.equal(shouldPromptReview({ count: NaN, lastPromptMs: null, nowMs: NOW }), false);
  assert.equal(
    shouldPromptReview({ count: 3, lastPromptMs: NOW, nowMs: NOW + REVIEW_COOLDOWN_MS }),
    true,
  );
});
