// Regression tests for how the two XP awards read stored workout documents:
// the local day a session belongs to, and which documents count at all.
// Run with the root suite: node --test worker/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSocialHandlers } from './social/handlers.js';
import { SERVER_TIMESTAMP } from './social/firestoreRest.js';
import {
  HABITS_XP,
  WEEKLY_CHALLENGE_XP,
  logDateKeyFromLog,
  isCountedWorkoutLog,
  countedWorkoutLogs,
  normalizeTzOffsetMinutes,
  weekStartForDateKey,
} from './social/weeklyChallenges.js';

// --- date attribution -----------------------------------------------------

test('a stored timestamp is placed on the local day, not the UTC day', () => {
  // 19:00 UTC on the 30th is 00:30 on the 31st in India (UTC+5:30).
  const evening = { completedAt: '2026-12-30T19:00:00.000Z' };
  assert.equal(logDateKeyFromLog(evening, null), '2026-12-30'); // UTC default
  assert.equal(logDateKeyFromLog(evening, null, { tzOffsetMinutes: 330 }), '2026-12-31');
  // 02:00 UTC on the 28th is still the 27th in New York (UTC-5).
  const early = { completedAt: '2026-12-28T02:00:00.000Z' };
  assert.equal(logDateKeyFromLog(early, null, { tzOffsetMinutes: -300 }), '2026-12-27');
  // Firestore Timestamps (what the app actually writes) work the same way.
  const seconds = Math.floor(Date.parse('2026-12-30T19:00:00.000Z') / 1000);
  assert.equal(
    logDateKeyFromLog({ completedAt: { seconds, nanoseconds: 0 } }, null, { tzOffsetMinutes: 330 }),
    '2026-12-31',
  );
});

test('a date key already stamped on the log wins over the timestamp', () => {
  assert.equal(
    logDateKeyFromLog({ local_date: '2026-12-29', completedAt: '2026-12-30T19:00:00.000Z' }, null, { tzOffsetMinutes: 330 }),
    '2026-12-29',
  );
  assert.equal(
    logDateKeyFromLog({ date: '2026-12-29', completedAt: '2026-12-30T19:00:00.000Z' }, null),
    '2026-12-29',
  );
  // An ISO string in `date` is a timestamp, not a key: it is shifted too.
  assert.equal(
    logDateKeyFromLog({ date: '2026-12-30T19:00:00.000Z' }, null, { tzOffsetMinutes: 330 }),
    '2026-12-31',
  );
  // No timestamp and no key: nothing is invented.
  assert.equal(logDateKeyFromLog({}, null), null);
  assert.equal(logDateKeyFromLog({}, '2026-12-30'), '2026-12-30');
});

test('the timezone hint is bounded and never absurd', () => {
  assert.equal(normalizeTzOffsetMinutes(330), 330);
  assert.equal(normalizeTzOffsetMinutes(-300.7), -300);
  assert.equal(normalizeTzOffsetMinutes('+60'), 60);
  assert.equal(normalizeTzOffsetMinutes(99999), 0);
  assert.equal(normalizeTzOffsetMinutes(-99999), 0);
  assert.equal(normalizeTzOffsetMinutes(undefined), 0);
  assert.equal(normalizeTzOffsetMinutes('nope'), 0);
});

// --- which documents count ------------------------------------------------

test('aborted fragments and impossible durations are not sessions', () => {
  assert.equal(isCountedWorkoutLog({ duration_seconds: 5 }), false);
  assert.equal(isCountedWorkoutLog({ duration_seconds: 10 }), true);
  assert.equal(isCountedWorkoutLog({ duration_seconds: 4 * 60 * 60 + 1 }), false);
  assert.equal(isCountedWorkoutLog({ duration: 'abc' }), false);
  assert.equal(isCountedWorkoutLog({ elapsed: 600 }), true);
  assert.equal(isCountedWorkoutLog({ duration_seconds: 600, uid: 'bob' }, 'alice'), false);
  assert.equal(isCountedWorkoutLog({ duration_seconds: 600, uid: 'alice' }, 'alice'), true);
});

test('counted logs drop fragments, duplicates and other accounts', () => {
  const logs = countedWorkoutLogs([
    { id: 'a', data: { duration_seconds: 600, completedAt: '2026-12-29T10:00:00.000Z' } },
    { id: 'a', data: { duration_seconds: 600, completedAt: '2026-12-29T10:00:00.000Z' } },
    { id: 'b', data: { duration_seconds: 5, completedAt: '2026-12-29T10:00:00.000Z' } },
    { id: 'c', data: { duration_seconds: 600, uid: 'bob', completedAt: '2026-12-29T10:00:00.000Z' } },
    { id: 'd', data: { duration_seconds: 600, completedAt: '2026-12-29T23:30:00.000Z' } },
  ], { uid: 'alice', tzOffsetMinutes: 330 });
  assert.deepEqual(logs.map((log) => log.id), ['a', 'd']);
  assert.deepEqual(logs.map((log) => log.dateKey), ['2026-12-29', '2026-12-30']);
});

// --- handler flows over a fake Firestore ----------------------------------

function preconditionError() {
  return Object.assign(new Error('precondition failed'), { rpcStatus: 'FAILED_PRECONDITION' });
}

class FakeFirestore {
  constructor() {
    this.docs = new Map();
    this.counter = 0;
  }

  seed(path, data) {
    this.docs.set(path, { data: structuredClone(data), updateTime: String(++this.counter) });
  }

  async getDoc(path) {
    const entry = this.docs.get(path);
    if (!entry) return { exists: false, data: null, updateTime: null, name: null, path };
    return {
      exists: true,
      data: structuredClone(entry.data),
      updateTime: entry.updateTime,
      name: `projects/test/databases/(default)/documents/${path}`,
      path,
    };
  }

  async commit(writes) {
    for (const write of writes) {
      const current = this.docs.get(write.path);
      const pre = write.precondition;
      if (pre?.exists === false && current) throw preconditionError();
      if (pre?.exists === true && !current) throw preconditionError();
      if (pre?.updateTime && (!current || current.updateTime !== pre.updateTime)) throw preconditionError();
    }
    for (const write of writes) {
      const current = this.docs.get(write.path);
      const next = structuredClone(current?.data || {});
      const fields = write.fields || {};
      if (write.mask?.length) {
        for (const key of write.mask) if (!(key in fields)) delete next[key];
      } else {
        for (const key of Object.keys(next)) delete next[key];
      }
      for (const [key, value] of Object.entries(fields)) {
        next[key] = value === SERVER_TIMESTAMP ? new Date().toISOString() : structuredClone(value);
      }
      this.docs.set(write.path, { data: next, updateTime: String(++this.counter) });
    }
  }

  async runQuery(collectionId, { filters = [], limit = 500, parentPath = null } = {}) {
    const prefix = parentPath ? `${parentPath}/${collectionId}/` : `${collectionId}/`;
    let entries = [...this.docs.entries()]
      .filter(([path]) => path.startsWith(prefix) && !path.slice(prefix.length).includes('/'))
      .map(([path, entry]) => ({
        path,
        name: `projects/test/databases/(default)/documents/${path}`,
        data: structuredClone(entry.data),
        updateTime: entry.updateTime,
      }))
      .sort((a, b) => a.path.localeCompare(b.path));
    for (const filter of filters) {
      entries = entries.filter((entry) => {
        const value = entry.data[filter.field];
        if (filter.op === 'array-contains') return Array.isArray(value) && value.includes(filter.value);
        return value === filter.value;
      });
    }
    return entries.slice(0, limit);
  }
}

function setup(uid) {
  const fake = new FakeFirestore();
  fake.seed('config/social', { enabled: true, allowlistUids: [] });
  fake.seed(`users/${uid}`, { xpTotal: 0, leaderboard_opt_in: true });
  fake.seed(`profiles/${uid}`, { handle: `${uid}_fit`, public: true });
  return { fake, handlers: createSocialHandlers(fake, { now: () => Date.parse('2026-12-31T12:00Z') }), uid };
}

const EVENING_UTC = '2026-12-30T19:00:00.000Z'; // 31st 00:30 in UTC+5:30

test('the habits bonus follows the device local day for a stored timestamp', async (t) => {
  await t.test('UTC+X: an evening session belongs to the next local day', async () => {
    const { fake, handlers, uid } = setup('dana');
    fake.seed(`users/${uid}/workouts/w1`, { completedAt: EVENING_UTC, duration_seconds: 900, type: 'strength' });
    fake.seed(`users/${uid}/checkins/2026-12-31`, { savedAt: 'x' });
    fake.seed(`users/${uid}/foodLogs/2026-12-31/entries/e1`, { mealType: 'breakfast' });

    // Read as a UTC day the session looks like it happened yesterday, so the
    // check-in and meal for the 31st find no workout: nothing is awarded.
    const asUtc = await handlers.handleSocial('/social/award-habits', { date: '2026-12-31' }, uid);
    assert.equal(asUtc.body.awarded, 0);
    assert.deepEqual(asUtc.body.missing, ['workout']);

    const asLocal = await handlers.handleSocial(
      '/social/award-habits', { date: '2026-12-31', tzOffsetMinutes: 330 }, uid,
    );
    assert.equal(asLocal.body.awarded, HABITS_XP, JSON.stringify(asLocal.body));
  });

  await t.test('a stamped local_date is used even with no offset sent', async () => {
    const { fake, handlers, uid } = setup('erin');
    fake.seed(`users/${uid}/workouts/w1`, {
      completedAt: EVENING_UTC, local_date: '2026-12-31', duration_seconds: 900, type: 'strength',
    });
    fake.seed(`users/${uid}/checkins/2026-12-31`, { savedAt: 'x' });
    fake.seed(`users/${uid}/foodLogs/2026-12-31/entries/e1`, { mealType: 'lunch' });
    const result = await handlers.handleSocial('/social/award-habits', { date: '2026-12-31' }, uid);
    assert.equal(result.body.awarded, HABITS_XP, JSON.stringify(result.body));
  });

  await t.test('a rest day still needs no workout', async () => {
    const { fake, handlers, uid } = setup('frank');
    fake.seed(`users/${uid}/schedule/thursday`, { is_rest_day: true });
    fake.seed(`users/${uid}/checkins/2026-12-31`, { savedAt: 'x' });
    fake.seed(`users/${uid}/foodLogs/2026-12-31/entries/e1`, { mealType: 'lunch' });
    const result = await handlers.handleSocial('/social/award-habits', { date: '2026-12-31' }, uid);
    assert.equal(result.body.awarded, HABITS_XP, JSON.stringify(result.body));
  });
});

test('an aborted session never satisfies a habit or a challenge', async () => {
  const { fake, handlers, uid } = setup('gina');
  const WEEK_START = weekStartForDateKey('2026-12-30');
  // A 5-second fragment and a 5-hour "session": neither is a completed workout.
  fake.seed(`users/${uid}/workouts/w1`, { completedAt: EVENING_UTC, duration_seconds: 5 });
  fake.seed(`users/${uid}/workouts/w2`, { completedAt: EVENING_UTC, duration_seconds: 5 * 60 * 60 });
  fake.seed(`users/${uid}/checkins/2026-12-31`, { savedAt: 'x' });
  fake.seed(`users/${uid}/foodLogs/2026-12-31/entries/e1`, { mealType: 'lunch' });

  const habits = await handlers.handleSocial(
    '/social/award-habits', { date: '2026-12-31', tzOffsetMinutes: 330 }, uid,
  );
  assert.equal(habits.body.awarded, 0);
  assert.deepEqual(habits.body.missing, ['workout']);

  fake.seed(`users/${uid}`, {
    xpTotal: 0, leaderboard_opt_in: true,
    weekly_challenges: { week: WEEK_START, ids: ['workouts'] },
  });
  const challenge = await handlers.handleSocial(
    '/social/award-weekly-challenge',
    { date: '2026-12-31', challengeId: 'workouts', tzOffsetMinutes: 330 },
    uid,
  );
  assert.equal(challenge.body.awarded, 0);
  assert.equal(challenge.body.value, 0);
  assert.equal(fake.docs.get(`users/${uid}`).data.xpTotal, 0);
});

test('duplicate documents and other accounts do not inflate a challenge', async () => {
  const { fake, handlers, uid } = setup('hana');
  const WEEK_START = weekStartForDateKey('2026-12-30');
  fake.seed(`users/${uid}`, {
    xpTotal: 0, leaderboard_opt_in: true,
    weekly_challenges: { week: WEEK_START, ids: ['workouts'] },
  });
  // Three documents, but two are the same session and one names another user.
  fake.seed(`users/${uid}/workouts/w1`, {
    id: 'session-1', completedAt: '2026-12-28T10:00:00.000Z', duration_seconds: 600,
  });
  fake.seed(`users/${uid}/workouts/w2`, {
    id: 'session-1', completedAt: '2026-12-28T10:00:00.000Z', duration_seconds: 600,
  });
  fake.seed(`users/${uid}/workouts/w3`, {
    id: 'session-2', uid: 'someone-else', completedAt: '2026-12-29T10:00:00.000Z', duration_seconds: 600,
  });
  const result = await handlers.handleSocial(
    '/social/award-weekly-challenge', { date: '2026-12-30', challengeId: 'workouts' }, uid,
  );
  assert.equal(result.body.awarded, 0);
  assert.equal(result.body.value, 1);
  assert.equal(fake.docs.get(`users/${uid}`).data.xpTotal, 0);
});

test('the challenge week boundary follows the local day of each session', async () => {
  const { fake, handlers, uid } = setup('ivan');
  // Sunday 2026-12-27 03:00 UTC is Saturday the 26th in New York: last week.
  fake.seed(`users/${uid}`, {
    xpTotal: 0, leaderboard_opt_in: true,
    weekly_challenges: { week: '2026-12-27', ids: ['workouts'] },
  });
  fake.seed(`users/${uid}/workouts/w0`, {
    completedAt: '2026-12-27T03:00:00.000Z', duration_seconds: 900,
  });
  fake.seed(`users/${uid}/workouts/w1`, {
    completedAt: '2026-12-28T15:00:00.000Z', duration_seconds: 900,
  });
  fake.seed(`users/${uid}/workouts/w2`, {
    completedAt: '2026-12-29T15:00:00.000Z', duration_seconds: 900,
  });

  const west = await handlers.handleSocial(
    '/social/award-weekly-challenge',
    { date: '2026-12-30', challengeId: 'workouts', tzOffsetMinutes: -300 },
    uid,
  );
  assert.equal(west.body.awarded, 0);
  assert.equal(west.body.value, 2);

  // The same documents read with the UTC day reach the target.
  const utc = await handlers.handleSocial(
    '/social/award-weekly-challenge', { date: '2026-12-30', challengeId: 'workouts' }, uid,
  );
  assert.equal(utc.body.awarded, WEEKLY_CHALLENGE_XP, JSON.stringify(utc.body));
});
