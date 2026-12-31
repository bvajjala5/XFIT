// Worker social unit tests: REST codec/JWT minting + handler flows over an
// in-memory fake Firestore client (precondition + updateMask semantics).
// Run in the root suite: node --test worker/social.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  SERVER_TIMESTAMP,
  FirestoreRestError,
  encodeValue,
  decodeValue,
  buildCommitBody,
  parseServiceAccount,
  mintAccessToken,
  _resetTokenCache,
} from './social/firestoreRest.js';
import { createSocialHandlers } from './social/handlers.js';
import { GROUP_CHALLENGE_XP } from './social/weeklyChallenges.js';

function preconditionError() {
  return new FirestoreRestError('precondition failed', { rpcStatus: 'FAILED_PRECONDITION', httpStatus: 400 });
}

class FakeFirestore {
  constructor() {
    this.docs = new Map();
    this.counter = 0;
    this.commitCount = 0;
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
    this.commitCount += 1;
    for (const write of writes) {
      const current = this.docs.get(write.path);
      const pre = write.precondition;
      if (pre?.exists === false && current) throw preconditionError();
      if (pre?.exists === true && !current) throw preconditionError();
      if (pre?.updateTime && (!current || current.updateTime !== pre.updateTime)) throw preconditionError();
    }
    for (const write of writes) {
      if (write.op === 'delete') {
        this.docs.delete(write.path);
        continue;
      }
      const current = this.docs.get(write.path);
      const next = structuredClone(current?.data || {});
      const fields = write.fields || {};
      const applyFields = (obj) => {
        for (const [key, value] of Object.entries(obj)) {
          next[key] = value === SERVER_TIMESTAMP ? new Date().toISOString() : structuredClone(value);
        }
      };
      if (write.mask?.length) {
        for (const key of write.mask) {
          if (!(key in fields)) delete next[key];
        }
        applyFields(fields);
      } else {
        for (const key of Object.keys(next)) delete next[key];
        applyFields(fields);
      }
      this.docs.set(write.path, { data: next, updateTime: String(++this.counter) });
    }
  }

  async runQuery(collectionId, { filters = [], limit = 500, startAfterName = null, parentPath = null } = {}) {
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
        if (filter.op === '>=' || filter.op === '<=' || filter.op === '>' || filter.op === '<') {
          const left = value instanceof Date ? value.toISOString() : value;
          const right = filter.value instanceof Date ? filter.value.toISOString() : filter.value;
          if (left == null || right == null) return false;
          if (filter.op === '>=') return left >= right;
          if (filter.op === '<=') return left <= right;
          if (filter.op === '>') return left > right;
          return left < right;
        }
        return value === filter.value;
      });
    }
    if (startAfterName) entries = entries.filter((entry) => entry.name > startAfterName);
    return entries.slice(0, limit);
  }
}

test('REST codec round-trips typed values', () => {
  const original = {
    s: 'hello', i: 42, f: 1.5, b: true, n: null,
    arr: [1, 'two'], map: { nested: 'x' },
  };
  assert.deepEqual(decodeValue(encodeValue(original)), original);
});

test('commit builder emits preconditions, masks, and server-time transforms', () => {
  const body = buildCommitBody([
    {
      op: 'create', path: 'handles/alice_fit', precondition: { exists: false },
      fields: { uid: 'alice', createdAt: SERVER_TIMESTAMP },
    },
    {
      op: 'update', path: 'users/alice', precondition: { updateTime: '2026-01-01T00:00:00Z' },
      mask: ['xpTotal', 'handle'],
      fields: { xpTotal: 20 },
    },
  ], 'demo-proj');
  const [create, update] = body.writes;
  assert.equal(create.currentDocument.exists, false);
  assert.equal(create.updateMask, undefined);
  assert.equal(create.updateTransforms[0].setToServerValue, 'REQUEST_TIME');
  assert.deepEqual(update.updateMask.fieldPaths, ['xpTotal', 'handle']);
  assert.equal(update.update.updateMask, undefined);
  assert.equal(update.currentDocument.updateTime, '2026-01-01T00:00:00Z');
});

test('commit posts to the :commit endpoint URL (no trailing slash)', async () => {
  const { createFirestoreRestClient } = await import('./social/firestoreRest.js');
  let capturedUrl = '';
  const client = createFirestoreRestClient({
    env: {
      FIREBASE_PROJECT_ID: 'demo-proj',
      FIRESTORE_API_BASE: 'http://127.0.0.1:8080',
    },
    fetchImpl: async (url) => {
      capturedUrl = url;
      return { ok: true, status: 200, json: async () => ({}) };
    },
  });
  await client.commit([{
    op: 'create', path: 'handles/alice_fit', precondition: { exists: false },
    fields: { uid: 'alice' },
  }]);
  assert.equal(
    capturedUrl,
    'http://127.0.0.1:8080/v1/projects/demo-proj/databases/(default)/documents:commit',
  );
});

test('service-account JWT is correctly signed and token is cached', async () => {
  _resetTokenCache();
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const privatePem = privateKey.export({ type: 'pkcs8', format: 'pem' });
  const publicPem = publicKey.export({ type: 'spki', format: 'pem' });
  const sa = parseServiceAccount(JSON.stringify({
    type: 'service_account',
    project_id: 'demo-proj',
    client_email: 'worker@demo-proj.iam.gserviceaccount.com',
    private_key: privatePem,
    token_uri: 'https://oauth2.googleapis.com/token',
  }));

  let calls = 0;
  let capturedAssertion = '';
  const fetchImpl = async (url, init) => {
    calls += 1;
    assert.equal(url, 'https://oauth2.googleapis.com/token');
    capturedAssertion = new URLSearchParams(init.body).get('assertion');
    return {
      ok: true,
      json: async () => ({ access_token: 'tok-123', expires_in: 3600 }),
    };
  };

  const token = await mintAccessToken(sa, { fetchImpl, nowMs: 1_700_000_000_000 });
  assert.equal(token, 'tok-123');
  const [h, p, s] = capturedAssertion.split('.');
  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${h}.${p}`);
  assert.equal(verifier.verify(publicPem, Buffer.from(s, 'base64url')), true);
  const claims = JSON.parse(Buffer.from(p, 'base64url').toString());
  assert.equal(claims.iss, 'worker@demo-proj.iam.gserviceaccount.com');
  assert.equal(claims.scope, 'https://www.googleapis.com/auth/datastore');

  const cached = await mintAccessToken(sa, { fetchImpl, nowMs: 1_700_000_000_000 });
  assert.equal(cached, 'tok-123');
  assert.equal(calls, 1);
});

test('social handlers end-to-end over fake Firestore', async (t) => {
  const fake = new FakeFirestore();
  const handlers = createSocialHandlers(fake);
  const alice = 'alice';
  const bob = 'bob';
  const todayKey = new Date().toISOString().slice(0, 10);

  fake.seed('config/social', { enabled: false, allowlistUids: [alice, bob] });
  fake.seed(`users/${alice}`, { leaderboard_opt_in: true, profile_picture: null });
  fake.seed(`users/${bob}`, { leaderboard_opt_in: true, profile_picture: null });

  await t.test('join claims handle/profile/code; taken handle rejected', async () => {
    const joined = await handlers.handleSocial('/social/join', { handle: 'alice_fit' }, alice);
    assert.equal(joined.status, 200, JSON.stringify(joined.body));
    assert.equal(joined.body.handle, 'alice_fit');
    assert.equal(joined.body.friendCode.length, 8);
    assert.equal(fake.docs.get(`profiles/${alice}`).data.handle, 'alice_fit');
    assert.equal(fake.docs.get('handles/alice_fit').data.uid, alice);

    const again = await handlers.handleSocial('/social/join', { handle: 'alice_two' }, alice);
    assert.equal(again.status, 409);

    const bobJoin = await handlers.handleSocial('/social/join', { handle: 'bob_fit' }, bob);
    assert.equal(bobJoin.status, 200, JSON.stringify(bobJoin.body));

    const taken = await handlers.handleSocial('/social/join', { handle: 'alice_fit' }, 'carol');
    assert.equal(taken.status, 403); // carol is not allowlisted while flag is off

    const resolved = await handlers.handleSocial(
      '/social/resolve-friend', { by: 'code', value: joined.body.friendCode }, bob,
    );
    assert.equal(resolved.status, 200);
    assert.equal(resolved.body.uid, alice);
  });

  await t.test('workout award is idempotent across replays', async () => {
    fake.seed(`users/${alice}/workouts/w1`, {
      duration_seconds: 600, target_seconds: 600, planned_sets: 10,
      sets: Array.from({ length: 10 }, () => ({})),
      workout_type: 'strength',
      completedAt: new Date().toISOString(),
    });
    const first = await handlers.handleSocial('/social/award-after-write', { kind: 'workout', logId: 'w1' }, alice);
    assert.equal(first.body.awarded, 20, JSON.stringify(first.body));
    const replay = await handlers.handleSocial('/social/award-after-write', { kind: 'workout', logId: 'w1' }, alice);
    assert.equal(replay.body.awarded, 0);
    assert.equal(fake.docs.get(`users/${alice}`).data.xpTotal, 20);
  });

  await t.test('health delta awards increments only, manual ignored', async () => {
    fake.seed(`users/${alice}/healthLogs/${todayKey}`, { steps: 5000, sources: { steps: 'health_connect' } });
    const first = await handlers.handleSocial('/social/award-after-write', { kind: 'health', date: todayKey }, alice);
    assert.equal(first.body.awarded, 5, JSON.stringify(first.body));

    fake.seed(`users/${alice}/healthLogs/${todayKey}`, { steps: 12500, sources: { steps: 'health_connect' } });
    const second = await handlers.handleSocial('/social/award-after-write', { kind: 'health', date: todayKey }, alice);
    assert.equal(second.body.awarded, 7, JSON.stringify(second.body));
    assert.equal(fake.docs.get(`users/${alice}`).data.xpTotal, 32);

    fake.seed(`users/${alice}/healthLogs/${todayKey}`, { steps: 99999, sources: { steps: 'manual' } });
    const manual = await handlers.handleSocial('/social/award-after-write', { kind: 'health', date: todayKey }, alice);
    assert.equal(manual.body.awarded, 0);
    assert.equal(fake.docs.get(`users/${alice}`).data.xpTotal, 32);
  });

  await t.test('kill switch off blocks awards with zero writes', async () => {
    fake.seed('config/social', { enabled: false, allowlistUids: [] });
    fake.seed(`users/${alice}/workouts/w2`, {
      duration_seconds: 600, target_seconds: 600, planned_sets: 10,
      sets: Array.from({ length: 10 }, () => ({})),
      workout_type: 'strength', completedAt: new Date().toISOString(),
    });
    const before = fake.commitCount;
    const gated = await handlers.handleSocial('/social/award-after-write', { kind: 'workout', logId: 'w2' }, alice);
    assert.equal(gated.body.awarded, 0);
    assert.equal(gated.body.reason, 'disabled');
    assert.equal(fake.commitCount, before);
  });
});

test('weekly rollover assigns leagues and resets week XP', async () => {
  const fake = new FakeFirestore();
  const handlers = createSocialHandlers(fake);
  fake.seed('profiles/alice', { handle: 'alice_fit', public: true, weekXp: 310, weekKey: '2026-12-07' });
  fake.seed('profiles/bob', { handle: 'bob_fit', public: true, weekXp: 10, weekKey: '2026-12-07' });
  // Monday 00:05 UTC after the seeded week — deterministic, not "now".
  const result = await handlers.weeklyRollover(Date.parse('2026-12-14T00:05:00Z'));
  assert.equal(result.monday, '2026-12-14');
  assert.equal(fake.docs.get('profiles/alice').data.league, 'Diamond');
  assert.equal(fake.docs.get('profiles/alice').data.weekXp, 0);
  assert.equal(fake.docs.get('profiles/alice').data.prevWeekXp, 310);
  assert.equal(fake.docs.get('profiles/bob').data.league, 'Bronze');
  const leagueDoc = fake.docs.get(`leaderboards/${result.monday}_Diamond`);
  assert.ok(leagueDoc);
  assert.equal(leagueDoc.data.rows[0].uid, 'alice');
});

test('weekly rollover is idempotent within the same week', async () => {
  const fake = new FakeFirestore();
  const handlers = createSocialHandlers(fake);
  fake.seed('profiles/alice', { handle: 'alice_fit', public: true, weekXp: 310, weekKey: '2026-12-07' });
  const mondayMs = Date.parse('2026-12-14T00:05:00Z');
  await handlers.weeklyRollover(mondayMs);

  // New-week XP earned after the rollover must survive a re-run (cron retry).
  fake.seed('profiles/alice', {
    ...fake.docs.get('profiles/alice').data,
    weekXp: 80,
  });
  await handlers.weeklyRollover(mondayMs);
  assert.equal(fake.docs.get('profiles/alice').data.weekXp, 80);
  assert.equal(fake.docs.get('profiles/alice').data.league, 'Diamond');
});

test('award mirrors XP totals onto the public profile', async () => {
  const fake = new FakeFirestore();
  const handlers = createSocialHandlers(fake);
  fake.seed('config/social', { enabled: true, allowlistUids: [] });
  fake.seed('users/alice', { leaderboard_opt_in: true, xpTotal: 0, streakDays: 0, weekXp: 0 });
  fake.seed('profiles/alice', {
    handle: 'alice_fit', public: true, xpTotal: 0, level: 1, streakDays: 0, weekXp: 0, weekKey: null,
  });
  fake.seed('users/alice/workouts/run1', {
    type: 'run', source: 'gps', duration_seconds: 1800, distance: 5,
    completedAt: new Date().toISOString(),
  });
  const res = await handlers.handleSocial('/social/award-after-write', { kind: 'workout', logId: 'run1' }, 'alice');
  assert.equal(res.status, 200);
  assert.equal(res.body.awarded, 20);
  const profile = fake.docs.get('profiles/alice').data;
  assert.equal(profile.xpTotal, 20);
  assert.equal(profile.weekXp, 20);
  assert.ok(profile.weekKey);
  assert.equal(fake.docs.get('users/alice').data.xpTotal, 20);
});

test('weekly rollover reads live week XP from users doc for stale profiles', async () => {
  const fake = new FakeFirestore();
  const handlers = createSocialHandlers(fake);
  // Profile is a stale join-time snapshot; the live totals sit on users/.
  fake.seed('profiles/alice', {
    handle: 'alice_fit', public: true, weekXp: 0, weekKey: '2026-12-07', xpTotal: 999, streakDays: 9,
  });
  fake.seed('users/alice', { weekXp: 200, weekKey: '2026-12-07', xpTotal: 1234, streakDays: 3 });
  const result = await handlers.weeklyRollover(Date.parse('2026-12-14T00:05:00Z'));
  assert.equal(result.monday, '2026-12-14');
  const profile = fake.docs.get('profiles/alice').data;
  assert.equal(profile.league, 'Platinum');
  assert.equal(profile.prevWeekXp, 200);
  assert.equal(profile.xpTotal, 1234);
  assert.equal(profile.streakDays, 3);
});

test('resolve-friend rejects path-like handles and malformed codes', async () => {
  const fake = new FakeFirestore();
  const handlers = createSocialHandlers(fake);
  const alice = 'alice';
  fake.seed('config/social', { enabled: true, allowlistUids: [] });
  fake.seed(`users/${alice}`, { leaderboard_opt_in: true });
  fake.seed('profiles/alice', { handle: 'alice_fit', public: true });
  fake.seed('handles/alice_fit', { uid: alice });
  fake.seed('handles/../../users/victim', { uid: 'victim' });

  const traversal = await handlers.handleSocial(
    '/social/resolve-friend', { by: 'handle', value: '../../users/victim' }, alice,
  );
  assert.equal(traversal.status, 400);

  const badCode = await handlers.handleSocial(
    '/social/resolve-friend', { by: 'code', value: '../../users/victim' }, alice,
  );
  assert.equal(badCode.status, 400);

  const badMode = await handlers.handleSocial(
    '/social/resolve-friend', { by: 'email', value: 'a@b.com' }, alice,
  );
  assert.equal(badMode.status, 400);

  const ok = await handlers.handleSocial(
    '/social/resolve-friend', { by: 'handle', value: '@alice_fit' }, 'bob',
  );
  assert.equal(ok.status, 200);
  assert.equal(ok.body.uid, alice);
});

function seedFriendPair(fake, { enabled = true } = {}) {
  fake.seed('config/social', { enabled, allowlistUids: [] });
  fake.seed('users/alice', { leaderboard_opt_in: true });
  fake.seed('users/bob', { leaderboard_opt_in: true });
  fake.seed('profiles/alice', { handle: 'alice_fit', public: true, xpTotal: 0 });
  fake.seed('profiles/bob', { handle: 'bob_fit', public: true, xpTotal: 0 });
  fake.seed('friendCodes/BOBCODE1', { uid: 'bob' });
  fake.seed('friendCodes/ALICECO1', { uid: 'alice' });
  fake.seed('handles/bob_fit', { uid: 'bob' });
}

test('friend-request creates a pending pair idempotently from either side', async () => {
  const fake = new FakeFirestore();
  seedFriendPair(fake);
  const handlers = createSocialHandlers(fake);

  const first = await handlers.handleSocial(
    '/social/friend-request', { by: 'code', value: 'BOBCODE1' }, 'alice',
  );
  assert.equal(first.status, 200);
  assert.equal(first.body.status, 'pending');
  assert.equal(first.body.created, true);
  const pairId = ['alice', 'bob'].sort().join('_');
  const doc = fake.docs.get(`friendships/${pairId}`);
  assert.ok(doc);
  assert.equal(doc.data.requester, 'alice');
  assert.equal(doc.data.status, 'pending');

  const again = await handlers.handleSocial(
    '/social/friend-request', { by: 'code', value: 'BOBCODE1' }, 'alice',
  );
  assert.equal(again.body.alreadyExists, true);
  assert.equal(again.body.status, 'pending');

  fake.seed('friendCodes/ALICECO1', { uid: 'alice' });
  const fromBob = await handlers.handleSocial(
    '/social/friend-request', { by: 'code', value: 'ALICECO1' }, 'bob',
  );
  assert.equal(fromBob.body.alreadyExists, true);
  assert.equal(fake.docs.get(`friendships/${pairId}`).data.requester, 'alice');
});

test('friend-request resets a declined pair to pending with caller as requester', async () => {
  const fake = new FakeFirestore();
  seedFriendPair(fake);
  const pairId = ['alice', 'bob'].sort().join('_');
  fake.seed(`friendships/${pairId}`, {
    members: ['alice', 'bob'], requester: 'alice', status: 'declined',
  });
  const handlers = createSocialHandlers(fake);

  const res = await handlers.handleSocial(
    '/social/friend-request', { by: 'handle', value: '@bob_fit' }, 'alice',
  );
  assert.equal(res.status, 200);
  assert.equal(res.body.reset, true);
  assert.equal(res.body.status, 'pending');
  const doc = fake.docs.get(`friendships/${pairId}`).data;
  assert.equal(doc.status, 'pending');
  assert.equal(doc.requester, 'alice');
});

test('friend-request rejects self-adds and disabled social', async () => {
  const fake = new FakeFirestore();
  seedFriendPair(fake);
  const handlers = createSocialHandlers(fake);

  const self = await handlers.handleSocial(
    '/social/friend-request', { by: 'code', value: 'ALICECO1' }, 'alice',
  );
  assert.equal(self.status, 400);

  const fakeOff = new FakeFirestore();
  seedFriendPair(fakeOff, { enabled: false });
  const offHandlers = createSocialHandlers(fakeOff);
  const disabled = await offHandlers.handleSocial(
    '/social/friend-request', { by: 'code', value: 'BOBCODE1' }, 'alice',
  );
  assert.equal(disabled.status, 403);
});

function seedGroupFixture(fake) {
  fake.seed('config/social', { enabled: true, allowlistUids: [] });
  for (const uid of ['alice', 'bob', 'carol']) {
    fake.seed(`users/${uid}`, { leaderboard_opt_in: true });
    fake.seed(`profiles/${uid}`, {
      handle: `${uid}_fit`, public: true, avatarUrl: null, xpTotal: 10, weekXp: 0,
    });
  }
}

test('friend groups: create, join, remove member, leave, delete', async () => {
  const fake = new FakeFirestore();
  seedGroupFixture(fake);
  const handlers = createSocialHandlers(fake);

  const created = await handlers.handleSocial('/social/group-create', { name: 'Leg Day Crew' }, 'alice');
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.code.length, 8);
  assert.deepEqual(fake.docs.get(`groups/${created.body.groupId}`).data.memberUids, ['alice']);

  const secondCreate = await handlers.handleSocial('/social/group-create', { name: 'Another' }, 'alice');
  assert.equal(secondCreate.status, 409);

  const badCode = await handlers.handleSocial('/social/group-join', { code: 'ZZZZZZZZ' }, 'bob');
  assert.equal(badCode.status, 404);

  const joined = await handlers.handleSocial('/social/group-join', { code: created.body.code }, 'bob');
  assert.equal(joined.status, 200, JSON.stringify(joined.body));
  const carolJoined = await handlers.handleSocial('/social/group-join', { code: created.body.code }, 'carol');
  assert.equal(carolJoined.status, 200);

  const removed = await handlers.handleSocial(
    '/social/group-remove-member', { groupId: created.body.groupId, memberUid: 'bob' }, 'alice',
  );
  assert.equal(removed.status, 200, JSON.stringify(removed.body));
  assert.deepEqual(
    fake.docs.get(`groups/${created.body.groupId}`).data.memberUids,
    ['alice', 'carol'],
  );

  const notOwner = await handlers.handleSocial(
    '/social/group-remove-member', { groupId: created.body.groupId, memberUid: 'alice' }, 'carol',
  );
  assert.equal(notOwner.status, 403);

  const left = await handlers.handleSocial('/social/group-leave', { groupId: created.body.groupId }, 'carol');
  assert.equal(left.status, 200);
  assert.deepEqual(fake.docs.get(`groups/${created.body.groupId}`).data.memberUids, ['alice']);

  const deleted = await handlers.handleSocial('/social/group-delete', { groupId: created.body.groupId }, 'alice');
  assert.equal(deleted.status, 200);
  assert.equal(fake.docs.has(`groups/${created.body.groupId}`), false);
  assert.equal(fake.docs.has(`groupCodes/${created.body.code}`), false);
});

test('consistency challenges count workouts and health-synced steps only', async () => {
  const fake = new FakeFirestore();
  seedGroupFixture(fake);
  const handlers = createSocialHandlers(fake);
  const today = new Date().toISOString().slice(0, 10);

  const created = await handlers.handleSocial('/social/group-create', { name: 'Step Squad' }, 'alice');
  const groupId = created.body.groupId;
  await handlers.handleSocial('/social/group-join', { code: created.body.code }, 'bob');

  const workoutChallenge = await handlers.handleSocial('/social/challenge-create', {
    groupId, type: 'workouts', target: 3, durationDays: 7,
  }, 'alice');
  assert.equal(workoutChallenge.status, 201, JSON.stringify(workoutChallenge.body));

  fake.seed('users/alice/workouts/w1', {
    duration_seconds: 600, type: 'strength', completedAt: new Date().toISOString(),
  });
  fake.seed('users/bob/workouts/short', {
    duration_seconds: 5, type: 'strength', completedAt: new Date().toISOString(),
  });
  // Runs obey the same 10s floor as strength: distance alone is not enough.
  fake.seed('users/alice/workouts/shortrun', {
    duration_seconds: 5, type: 'run', distance: 150, completedAt: new Date().toISOString(),
  });
  fake.seed('users/bob/workouts/run1', {
    duration_seconds: 30, type: 'run', distance: 120, completedAt: new Date().toISOString(),
  });

  const synced = await handlers.handleSocial('/social/challenge-sync', {
    challengeId: workoutChallenge.body.challengeId,
  }, 'bob');
  assert.equal(synced.status, 200, JSON.stringify(synced.body));
  const workoutRows = new Map(synced.body.rows.map((row) => [row.uid, row.value]));
  assert.equal(workoutRows.get('alice'), 1, "alice's 5s run must not count");
  assert.equal(workoutRows.get('bob'), 1, "bob's 30s run counts, his 5s strength does not");

  const stepsChallenge = await handlers.handleSocial('/social/challenge-create', {
    groupId, type: 'steps', target: 50000, durationDays: 7,
  }, 'bob');
  assert.equal(stepsChallenge.status, 201);
  fake.seed(`users/alice/healthLogs/${today}`, { date: today, steps: 6000, sources: { steps: 'health_connect' } });
  fake.seed(`users/bob/healthLogs/${today}`, { date: today, steps: 9000, sources: { steps: 'manual' } });

  const stepSync = await handlers.handleSocial('/social/challenge-sync', {
    challengeId: stepsChallenge.body.challengeId,
  }, 'alice');
  assert.equal(stepSync.status, 200);
  const stepRows = new Map(stepSync.body.rows.map((row) => [row.uid, row.value]));
  assert.equal(stepRows.get('alice'), 6000);
  assert.equal(stepRows.get('bob'), 0, 'manual steps must never count');

  const outsider = await handlers.handleSocial('/social/challenge-create', {
    groupId, type: 'workouts', target: 1, durationDays: 7,
  }, 'carol');
  assert.equal(outsider.status, 403);
});

test('consistency challenge completion pays XP once per member and respects the daily cap', async () => {
  const fake = new FakeFirestore();
  seedGroupFixture(fake);
  const handlers = createSocialHandlers(fake);
  const today = new Date().toISOString().slice(0, 10);

  const created = await handlers.handleSocial('/social/group-create', { name: 'Finish Line' }, 'alice');
  const groupId = created.body.groupId;
  await handlers.handleSocial('/social/group-join', { code: created.body.code }, 'bob');
  const challenge = await handlers.handleSocial('/social/challenge-create', {
    groupId, type: 'workouts', target: 1, durationDays: 7,
  }, 'alice');
  const challengeId = challenge.body.challengeId;
  fake.seed('users/alice/workouts/w1', {
    duration_seconds: 600, type: 'strength', completedAt: new Date().toISOString(),
  });

  const bobSync = await handlers.handleSocial('/social/challenge-sync', { challengeId }, 'bob');
  assert.equal(bobSync.body.awarded, 0);
  assert.equal(fake.docs.get('profiles/bob').data.xpTotal, 10);

  const aliceSync = await handlers.handleSocial('/social/challenge-sync', { challengeId }, 'alice');
  assert.equal(aliceSync.body.awarded, GROUP_CHALLENGE_XP, JSON.stringify(aliceSync.body));
  assert.equal(fake.docs.get('users/alice').data.xpTotal, GROUP_CHALLENGE_XP);
  assert.equal(fake.docs.get('profiles/alice').data.xpTotal, GROUP_CHALLENGE_XP);
  assert.ok(fake.docs.has(`users/alice/xpEvents/group-challenge:${challengeId}`));

  const replay = await handlers.handleSocial('/social/challenge-sync', { challengeId }, 'alice');
  assert.equal(replay.body.awarded, 0);
  assert.equal(fake.docs.get('users/alice').data.xpTotal, GROUP_CHALLENGE_XP);

  // A second challenge still respects the shared 100 XP daily cap.
  const second = await handlers.handleSocial('/social/challenge-create', {
    groupId, type: 'workouts', target: 1, durationDays: 7,
  }, 'alice');
  fake.seed(`users/alice/xpDaily/${today}`, { xp: 90 });
  const capped = await handlers.handleSocial('/social/challenge-sync', {
    challengeId: second.body.challengeId,
  }, 'alice');
  assert.equal(capped.body.awarded, 10, JSON.stringify(capped.body));
  assert.equal(fake.docs.get(`users/alice/xpDaily/${today}`).data.xp, 100);
});

test('late joiner enters active challenges; removed creator cannot delete', async () => {
  const fake = new FakeFirestore();
  seedGroupFixture(fake);
  const handlers = createSocialHandlers(fake);

  const created = await handlers.handleSocial('/social/group-create', { name: 'Late Crew' }, 'alice');
  const groupId = created.body.groupId;
  const challenge = await handlers.handleSocial('/social/challenge-create', {
    groupId, type: 'workouts', target: 2, durationDays: 7,
  }, 'alice');
  assert.equal(challenge.status, 201);

  // Bob joins after the challenge started: he must appear in it.
  await handlers.handleSocial('/social/group-join', { code: created.body.code }, 'bob');
  const challengeDoc = fake.docs.get(`challenges/${challenge.body.challengeId}`).data;
  assert.ok(challengeDoc.memberUids.includes('bob'));
  assert.ok(challengeDoc.rows.some((row) => row.uid === 'bob' && row.value === 0));

  // Bob creates a challenge, alice (owner) removes him, and he loses delete rights.
  const bobChallenge = await handlers.handleSocial('/social/challenge-create', {
    groupId, type: 'steps', target: 1000, durationDays: 7,
  }, 'bob');
  assert.equal(bobChallenge.status, 201);
  await handlers.handleSocial(
    '/social/group-remove-member', { groupId, memberUid: 'bob' }, 'alice',
  );
  const bobDelete = await handlers.handleSocial('/social/challenge-delete', {
    challengeId: bobChallenge.body.challengeId,
  }, 'bob');
  assert.equal(bobDelete.status, 403);
  assert.equal(fake.docs.has(`challenges/${bobChallenge.body.challengeId}`), true);
});
