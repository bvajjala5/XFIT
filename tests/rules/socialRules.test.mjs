// Firestore rules emulator tests for the 1.4.0 social rules draft.
// Run via: npm run test:rules (firebase emulators:exec, demo project only —
// never point this at the real project; initializeTestEnvironment + the
// demo- project id keep everything inside the local emulator.)
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
} from '@firebase/rules-unit-testing';

let testEnv;
const aliceUid = 'alice';
const bobUid = 'bob';

function contexts() {
  return {
    unauth: testEnv.unauthenticatedContext(),
    alice: testEnv.authenticatedContext(aliceUid),
    bob: testEnv.authenticatedContext(bobUid),
    admin: testEnv.authenticatedContext('admin-user', { admin: true }),
  };
}

before(async () => {
  const rules = readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8');
  testEnv = await initializeTestEnvironment({
    projectId: 'demo-uttar',
    firestore: { host: '127.0.0.1', port: 8080, rules },
  });
});

beforeEach(async () => {
  await testEnv.clearFirestore();
});

after(async () => {
  await testEnv.cleanup();
});

test('owner can write ordinary profile fields, never server XP fields', async () => {
  const { alice } = contexts();
  const db = alice.firestore();
  await assertSucceeds(db.doc(`users/${aliceUid}`).set({ displayName: 'Alice' }));
  await assertSucceeds(db.doc(`users/${aliceUid}`).update({ leaderboard_opt_in: true }));
  await assertFails(db.doc(`users/${aliceUid}`).update({ xpTotal: 9999 }));
  await assertFails(db.doc(`users/${aliceUid}`).update({ level: 99 }));
  await assertFails(db.doc(`users/${aliceUid}`).update({ weekXp: 500 }));
  await assertFails(db.doc(`users/${bobUid}`).set({ xpTotal: 1, displayName: 'Bob' }));
});

test('existing owner subcollections still work for the owner only', async () => {
  const { alice, bob } = contexts();
  const adb = alice.firestore();
  const bdb = bob.firestore();
  await assertSucceeds(adb.doc(`users/${aliceUid}/workouts/w1`).set({ duration_seconds: 600 }));
  await assertSucceeds(adb.doc(`users/${aliceUid}/healthLogs/2026-12-12`).set({ steps: 5000 }));
  await assertFails(bdb.doc(`users/${aliceUid}/workouts/w1`).get());
  await assertFails(bdb.doc(`users/${aliceUid}/workouts/w2`).set({ duration_seconds: 5 }));
});

test('XP ledger collections are read-own, write-never for clients', async () => {
  const { alice, bob } = contexts();
  const adb = alice.firestore();
  const bdb = bob.firestore();
  await assertFails(adb.doc(`users/${aliceUid}/xpEvents/e1`).set({ xp: 10 }));
  await assertFails(adb.doc(`users/${aliceUid}/xpDaily/2026-12-12`).set({ xp: 10 }));
  await assertFails(adb.doc(`users/${aliceUid}/xpHealthDaily/2026-12-12`).set({ stepsAwardedTo: 1 }));
  // Seed one via security-rules-disabled context, then check reads.
  await testEnv.withSecurityRulesDisabled(async (ctx) => { const adminDb = ctx.firestore();
    await adminDb.doc(`users/${aliceUid}/xpEvents/e1`).set({ xp: 10, type: 'workout' });
  });
  await assertSucceeds(adb.doc(`users/${aliceUid}/xpEvents/e1`).get());
  await assertFails(bdb.doc(`users/${aliceUid}/xpEvents/e1`).get());
});

test('blocks are owner-private', async () => {
  const { alice, bob } = contexts();
  const adb = alice.firestore();
  const bdb = bob.firestore();
  await assertSucceeds(adb.doc(`users/${aliceUid}/blocks/${bobUid}`).set({ uid: bobUid }));
  await assertSucceeds(adb.doc(`users/${aliceUid}/blocks/${bobUid}`).get());
  await assertFails(bdb.doc(`users/${aliceUid}/blocks/${bobUid}`).get());
});

test('profiles and handles are world-readable signed-in, never client-writable', async () => {
  const { alice, bob, unauth } = contexts();
  const adb = alice.firestore();
  const bdb = bob.firestore();
  const udb = unauth.firestore();
  await testEnv.withSecurityRulesDisabled(async (ctx) => { const adminDb = ctx.firestore();
    await adminDb.doc(`profiles/${bobUid}`).set({ handle: 'bob_fit', xpTotal: 42, public: true });
    await adminDb.doc('handles/bob_fit').set({ uid: bobUid });
  });
  await assertSucceeds(adb.doc(`profiles/${bobUid}`).get());
  await assertSucceeds(adb.doc('handles/bob_fit').get());
  await assertFails(udb.doc(`profiles/${bobUid}`).get());
  await assertFails(bdb.doc(`profiles/${bobUid}`).set({ handle: 'bob2' }));
  await assertFails(bdb.doc('handles/bob_fit').set({ uid: bobUid }));
});

test('friend codes are fully server-only', async () => {
  const { alice } = contexts();
  const adb = alice.firestore();
  await testEnv.withSecurityRulesDisabled(async (ctx) => { const adminDb = ctx.firestore();
    await adminDb.doc('friendCodes/ABCD2345').set({ uid: bobUid });
  });
  await assertFails(adb.doc('friendCodes/ABCD2345').get());
  await assertFails(adb.doc('friendCodes/ZZZZ9999').set({ uid: aliceUid }));
});

test('friendships: only a member can create pending, only the other member can accept', async () => {
  const { alice, bob } = contexts();
  const adb = alice.firestore();
  const bdb = bob.firestore();
  const pairId = [aliceUid, bobUid].sort().join('_');
  const ref = () => adb.doc(`friendships/${pairId}`);

  // Bob cannot create a request claiming Alice as requester.
  await assertFails(
    bdb.doc(`friendships/${pairId}`).set({
      members: [aliceUid, bobUid], requester: aliceUid, status: 'pending',
    }),
  );
  // Alice creates a valid pending request.
  await assertSucceeds(
    ref().set({ members: [aliceUid, bobUid], requester: aliceUid, status: 'pending' }),
  );
  // Requester cannot self-accept or rewrite members.
  await assertFails(ref().update({ status: 'accepted' }));
  await assertFails(bdb.doc(`friendships/${pairId}`).update({ status: 'accepted', members: [bobUid] }));
  // The other member accepts.
  await assertSucceeds(bdb.doc(`friendships/${pairId}`).update({ status: 'accepted' }));
  const snap = await ref().get();
  assert.equal(snap.data().status, 'accepted');
  // Either member may remove or block afterwards.
  await assertSucceeds(adb.doc(`friendships/${pairId}`).update({ status: 'blocked', blockedBy: aliceUid }));
  // Non-members cannot read.
  const carol = testEnv.authenticatedContext('carol');
  await assertFails(carol.firestore().doc(`friendships/${pairId}`).get());
});

test('reports are create-only with enum reasons, admin-readable', async () => {
  const { alice, bob, admin } = contexts();
  const adb = alice.firestore();
  const bdb = bob.firestore();
  const admindb = admin.firestore();

  await assertSucceeds(
    adb.collection('reports').add({
      reporter: aliceUid, targetUid: bobUid, targetKind: 'profile',
      reason: 'spam', status: 'open',
    }),
  );
  // Free-text field is rejected by the key allowlist.
  await assertFails(
    adb.collection('reports').add({
      reporter: aliceUid, targetUid: bobUid, targetKind: 'profile',
      reason: 'spam', status: 'open', message: 'he said something mean',
    }),
  );
  // Forged reporter is rejected.
  await assertFails(
    adb.collection('reports').add({
      reporter: bobUid, targetUid: aliceUid, targetKind: 'profile',
      reason: 'spam', status: 'open',
    }),
  );
  // Unknown reason enum is rejected.
  await assertFails(
    adb.collection('reports').add({
      reporter: aliceUid, targetUid: bobUid, targetKind: 'profile',
      reason: 'vibes', status: 'open',
    }),
  );
  // Only admins can list the queue.
  await assertFails(bdb.collection('reports').get());
  await assertSucceeds(admindb.collection('reports').get());
});

test('leaderboards and config are read-signed-in, write-admin/server only', async () => {
  const { alice, admin } = contexts();
  const adb = alice.firestore();
  const admindb = admin.firestore();
  await testEnv.withSecurityRulesDisabled(async (ctx) => { const adminDb = ctx.firestore();
    await adminDb.doc('leaderboards/2026-12-07_Gold').set({ rows: [] });
    await adminDb.doc('config/social').set({ enabled: false });
  });
  await assertSucceeds(adb.doc('leaderboards/2026-12-07_Gold').get());
  await assertFails(adb.doc('leaderboards/2026-12-07_Gold').set({ rows: [{ uid: aliceUid, weeklyXp: 1e9 }] }));
  await assertSucceeds(adb.doc('config/social').get());
  await assertFails(adb.doc('config/social').set({ enabled: true }));
  await assertSucceeds(admindb.doc('config/social').set({ enabled: false }));
});

test('sharedWorkouts regression: existing publish rules intact', async () => {
  const { alice, bob } = contexts();
  const adb = alice.firestore();
  const bdb = bob.firestore();
  await assertSucceeds(
    adb.doc('sharedWorkouts/s1').set({
      sharedBy: aliceUid, sharedByName: 'Alice', importCount: 0, title: 'Test',
    }),
  );
  await assertFails(
    bdb.doc('sharedWorkouts/s2').set({
      sharedBy: aliceUid, sharedByName: 'Alice', importCount: 0,
    }),
  );
  await assertSucceeds(bdb.doc('sharedWorkouts/s1').get());
});

test('groups and challenges: member-readable, server-write-only', async () => {
  const { alice, bob } = contexts();
  const adb = alice.firestore();
  const bdb = bob.firestore();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const adminDb = ctx.firestore();
    await adminDb.doc('groups/g1').set({
      name: 'Leg Day Crew', ownerUid: aliceUid, code: 'ABCD2345',
      memberUids: [aliceUid, bobUid], members: [],
    });
    await adminDb.doc('groupCodes/ABCD2345').set({ groupId: 'g1' });
    await adminDb.doc('challenges/c1').set({
      groupId: 'g1', memberUids: [aliceUid, bobUid], rows: [], status: 'active',
    });
  });

  await assertSucceeds(adb.doc('groups/g1').get());
  await assertSucceeds(bdb.doc('challenges/c1').get());
  const carol = testEnv.authenticatedContext('carol');
  await assertFails(carol.firestore().doc('groups/g1').get());
  await assertFails(carol.firestore().doc('challenges/c1').get());

  // Membership queries must be provable from the query filter.
  await assertSucceeds(
    adb.collection('groups').where('memberUids', 'array-contains', aliceUid).get(),
  );
  await assertFails(carol.firestore().collection('groups').get());

  await assertFails(adb.doc('groups/g1').update({ memberUids: [aliceUid] }));
  await assertFails(adb.doc('groups/g2').set({ name: 'Fake', memberUids: [aliceUid] }));
  await assertFails(adb.doc('challenges/c2').set({ groupId: 'g1', memberUids: [aliceUid] }));
  await assertFails(adb.doc('groupCodes/ABCD2345').get());
});

test('meal batch creates an enumerable day and private entries together', async () => {
  const { alice, bob } = contexts();
  const db = alice.firestore();
  const day = db.doc('users/alice/foodLogs/2026-01-01');
  const entry = day.collection('entries').doc('breakfast');
  const batch = db.batch();
  batch.set(day, { date: day.id }, { merge: true });
  batch.set(entry, { name: 'Toast' });
  await assertSucceeds(batch.commit());
  assert.equal((await day.parent.get()).size, 1);
  assert.equal((await day.collection('entries').get()).size, 1);
  await assertFails(bob.firestore().doc(day.path).get());
  await assertFails(bob.firestore().doc(entry.path).get());
});

test('replacing a manual field clears the nested flag without disturbing other sources', async () => {
  const { default: firebase } = await import('firebase/compat/app');
  await import('firebase/compat/firestore');
  const ref = contexts().alice.firestore().doc('users/alice/healthLogs/2026-01-01');
  await ref.set({ steps: 100, sleep: 7, sources: { steps: 'manual', sleep: 'manual' } });
  await ref.set({ sources: { sleep: 'manual' } }, { merge: true });
  assert.equal((await ref.get()).data().sources.steps, 'manual');
  const remove = firebase.firestore.FieldValue.delete();
  await ref.set({ steps: remove, sources: { steps: remove } }, { merge: true });
  assert.deepEqual((await ref.get()).data(), { sleep: 7, sources: { sleep: 'manual' } });
});
