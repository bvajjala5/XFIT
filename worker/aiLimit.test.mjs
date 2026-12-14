import test from 'node:test';
import assert from 'node:assert/strict';
import { AI_DAILY_LIMIT, aiLimitExceeded, aiUsageDayKey, consumeAiQuota } from './aiLimit.js';

test('aiUsageDayKey is a UTC yyyy-mm-dd key', () => {
  assert.equal(aiUsageDayKey(new Date('2026-12-13T23:30:00Z')), '2026-12-13');
  assert.equal(aiUsageDayKey(new Date('2026-01-05T00:00:00Z')), '2026-01-05');
});

test('aiLimitExceeded boundary', () => {
  assert.equal(aiLimitExceeded(0), false);
  assert.equal(aiLimitExceeded(AI_DAILY_LIMIT - 1), false);
  assert.equal(aiLimitExceeded(AI_DAILY_LIMIT), true);
  assert.equal(aiLimitExceeded(AI_DAILY_LIMIT + 5), true);
  assert.equal(aiLimitExceeded(undefined), false);
});

function fakeClient(initial) {
  const docs = new Map(Object.entries(initial || {}));
  return {
    docs,
    async getDoc(path) {
      const data = docs.get(path);
      return data
        ? { exists: true, data, updateTime: 't1' }
        : { exists: false, data: null, updateTime: null };
    },
    async commit(writes) {
      for (const write of writes) {
        if (write.op === 'create' && docs.has(write.path)) {
          throw new Error('ALREADY_EXISTS precondition failed');
        }
        docs.set(write.path, { ...write.fields });
      }
    },
  };
}

test('consumeAiQuota creates then increments, and stops at the limit', async () => {
  const now = new Date('2026-12-13T10:00:00Z');
  const client = fakeClient();

  const first = await consumeAiQuota(client, 'alice', { now });
  assert.equal(first.allowed, true);
  assert.equal(first.count, 1);
  assert.equal(first.dayKey, '2026-12-13');

  const second = await consumeAiQuota(client, 'alice', { now });
  assert.equal(second.count, 2);

  const full = fakeClient({
    'users/alice/aiUsage/2026-12-13': { count: AI_DAILY_LIMIT },
  });
  const blocked = await consumeAiQuota(full, 'alice', { now });
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.count, AI_DAILY_LIMIT);
});

test('consumeAiQuota fails open when Firestore is down', async () => {
  const broken = {
    async getDoc() { throw new Error('Firestore unavailable'); },
    async commit() { throw new Error('Firestore unavailable'); },
  };
  const result = await consumeAiQuota(broken, 'alice', { now: new Date() });
  assert.equal(result.allowed, true);
  assert.equal(result.degraded, true);
});
