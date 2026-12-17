import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AI_DAILY_LIMIT,
  UTTAR_PRO_DAILY_LIMIT,
  UTTAR_PRO_GIFT_DAYS,
  acceptedProGiftTimes,
  aiLimitExceeded,
  aiUsageDayKey,
  computeProUntilMs,
  consumeAiQuota,
  consumeGlobalAiQuota,
  isValidProGift,
  limitForEntitlements,
  paidProUntilMs,
  resolveAiDailyLimit,
} from './aiLimit.js';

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

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date('2026-12-15T12:00:00.000Z');
const NOW_MS = NOW.getTime();

const validGift = {
  kind: 'uttar_pro',
  tier: 'pro',
  dailyLimit: UTTAR_PRO_DAILY_LIMIT,
  days: UTTAR_PRO_GIFT_DAYS,
};

test('isValidProGift accepts only the exact Pro pack', () => {
  assert.equal(isValidProGift(validGift), true);
  assert.equal(isValidProGift({ ...validGift, dailyLimit: 99999 }), false);
  assert.equal(isValidProGift({ ...validGift, days: 3650 }), false);
  assert.equal(isValidProGift({ ...validGift, tier: 'free' }), false);
  assert.equal(isValidProGift({ amount: 20 }), false);
  assert.equal(isValidProGift(null), false);
});

test('computeProUntilMs grants one gift period and stacks repeats', () => {
  const accepted = NOW_MS - DAY;
  assert.equal(computeProUntilMs([accepted], NOW_MS), accepted + UTTAR_PRO_GIFT_DAYS * DAY);
  assert.equal(
    computeProUntilMs([accepted, accepted], NOW_MS),
    accepted + 2 * UTTAR_PRO_GIFT_DAYS * DAY,
  );
  // No valid times -> no coverage.
  assert.equal(computeProUntilMs([], NOW_MS), 0);
  assert.equal(computeProUntilMs([NOW_MS + 30 * DAY], NOW_MS), 0);
});

test('acceptedProGiftTimes joins accepted notifications to valid gifts only', () => {
  const gifts = new Map([
    ['g1', validGift],
    ['g2', { ...validGift, dailyLimit: 99999 }],
  ]);
  const notifications = [
    { type: 'gift', responded: 'accepted', giftId: 'g1', respondedAt: '2026-12-14T12:00:00.000Z' },
    { type: 'gift', responded: 'accepted', giftId: 'g2', respondedAt: '2026-12-14T12:00:00.000Z' },
    { type: 'gift', responded: 'accepted', giftId: 'missing', respondedAt: '2026-12-14T12:00:00.000Z' },
    { type: 'gift', responded: 'declined', giftId: 'g1', respondedAt: '2026-12-14T12:00:00.000Z' },
    { type: 'reminder', responded: 'accepted', giftId: 'g1', respondedAt: '2026-12-14T12:00:00.000Z' },
  ];
  assert.deepEqual(acceptedProGiftTimes(gifts, notifications), [Date.parse('2026-12-14T12:00:00.000Z')]);
});

test('limitForEntitlements is Pro only while coverage is active', () => {
  const gifts = new Map([['g1', validGift]]);
  const accepted = [{ type: 'gift', responded: 'accepted', giftId: 'g1', respondedAt: '2026-12-14T12:00:00.000Z' }];
  const pro = limitForEntitlements(gifts, accepted, NOW);
  assert.equal(pro.isPro, true);
  assert.equal(pro.limit, UTTAR_PRO_DAILY_LIMIT);

  const expired = [{ type: 'gift', responded: 'accepted', giftId: 'g1', respondedAt: '2026-11-01T12:00:00.000Z' }];
  const free = limitForEntitlements(gifts, expired, NOW);
  assert.equal(free.isPro, false);
  assert.equal(free.limit, AI_DAILY_LIMIT);
});

test('resolveAiDailyLimit reads gifts+notifications and fails safe to free', async () => {
  const client = {
    async getDoc() { return { exists: false, data: null, updateTime: null }; },
    async runQuery(collectionId) {
      if (collectionId === 'gifts') {
        return [{ path: 'users/alice/gifts/g1', data: validGift }];
      }
      return [{
        path: 'users/alice/notifications/g1',
        data: { type: 'gift', responded: 'accepted', giftId: 'g1', respondedAt: '2026-12-14T12:00:00.000Z' },
      }];
    },
  };
  const resolved = await resolveAiDailyLimit(client, 'alice', { now: NOW });
  assert.equal(resolved.isPro, true);
  assert.equal(resolved.limit, UTTAR_PRO_DAILY_LIMIT);

  const broken = {
    async runQuery() { throw new Error('Firestore unavailable'); },
    async getDoc() { throw new Error('Firestore unavailable'); },
  };
  const fallenBack = await resolveAiDailyLimit(broken, 'alice', { now: NOW });
  assert.equal(fallenBack.limit, AI_DAILY_LIMIT);
  assert.equal(fallenBack.degraded, true);
});

test('paidProUntilMs only honours the exact server-written shape', () => {
  const future = NOW_MS + 20 * DAY;
  const good = { source: 'play_billing', productId: 'uttar_pro_monthly', expiryTimeMs: future };
  assert.equal(paidProUntilMs(good, NOW_MS), future);
  assert.equal(paidProUntilMs(null, NOW_MS), 0);
  assert.equal(paidProUntilMs({ ...good, source: 'client' }, NOW_MS), 0);
  assert.equal(paidProUntilMs({ ...good, productId: 'uttar_pro_yearly' }, NOW_MS), 0);
  assert.equal(paidProUntilMs({ ...good, expiryTimeMs: NOW_MS + 500 * DAY }, NOW_MS), 0);
  assert.equal(paidProUntilMs({ ...good, expiryTimeMs: 'soon' }, NOW_MS), 0);
});

test('limitForEntitlements grants Pro from an active paid subscription alone', () => {
  const active = { source: 'play_billing', productId: 'uttar_pro_monthly', expiryTimeMs: NOW_MS + 10 * DAY };
  const paid = limitForEntitlements(new Map(), [], NOW, active);
  assert.equal(paid.isPro, true);
  assert.equal(paid.limit, UTTAR_PRO_DAILY_LIMIT);
  assert.equal(paid.proUntil, new Date(NOW_MS + 10 * DAY).toISOString());

  const expired = { ...active, expiryTimeMs: NOW_MS - DAY };
  const free = limitForEntitlements(new Map(), [], NOW, expired);
  assert.equal(free.isPro, false);
  assert.equal(free.limit, AI_DAILY_LIMIT);
});

test('resolveAiDailyLimit honours a paid subscription doc', async () => {
  const client = {
    async getDoc() {
      return {
        exists: true,
        data: { source: 'play_billing', productId: 'uttar_pro_monthly', expiryTimeMs: NOW_MS + 5 * DAY },
        updateTime: 't1',
      };
    },
    async runQuery() { return []; },
  };
  const resolved = await resolveAiDailyLimit(client, 'alice', { now: NOW });
  assert.equal(resolved.isPro, true);
  assert.equal(resolved.limit, UTTAR_PRO_DAILY_LIMIT);
});

test('consumeAiQuota honours a raised (Pro) limit', async () => {
  const client = fakeClient({
    'users/alice/aiUsage/2026-12-15': { count: AI_DAILY_LIMIT },
  });
  const result = await consumeAiQuota(client, 'alice', { now: NOW, limit: UTTAR_PRO_DAILY_LIMIT });
  assert.equal(result.allowed, true);
  assert.equal(result.count, AI_DAILY_LIMIT + 1);
  assert.equal(result.limit, UTTAR_PRO_DAILY_LIMIT);
});

test('consumeGlobalAiQuota increments a shared daily counter and stops at the cap', async () => {
  const now = new Date('2026-12-15T10:00:00Z');
  const client = fakeClient();
  const first = await consumeGlobalAiQuota(client, { now, limit: 2 });
  assert.equal(first.allowed, true);
  assert.equal(first.count, 1);
  assert.equal(first.dayKey, '2026-12-15');
  const second = await consumeGlobalAiQuota(client, { now, limit: 2 });
  assert.equal(second.count, 2);
  const blocked = await consumeGlobalAiQuota(client, { now, limit: 2 });
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.count, 2);
  // The counter lives outside any single user's usage docs.
  assert.equal(client.docs.has('aiGlobalUsage/2026-12-15'), true);
  assert.equal(client.docs.has('users/alice/aiUsage/2026-12-15'), false);
});

test('consumeGlobalAiQuota fails open when Firestore is down', async () => {
  const broken = {
    async getDoc() { throw new Error('Firestore unavailable'); },
    async commit() { throw new Error('Firestore unavailable'); },
  };
  const result = await consumeGlobalAiQuota(broken, { now: new Date() });
  assert.equal(result.allowed, true);
  assert.equal(result.degraded, true);
});
