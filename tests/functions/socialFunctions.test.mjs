// Functions emulator integration tests: XP triggers + callable flows.
// Run via: npm run test:functions-emu (demo project, emulators only).
// Seeded and asserted through the Admin SDK (which targets the emulators
// via FIRESTORE_EMULATOR_HOST / FIREBASE_AUTH_EMULATOR_HOST); callables
// are exercised over HTTP with Auth-emulator id tokens.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const requireFromFunctions = createRequire(new URL('../../functions/package.json', import.meta.url));
const admin = requireFromFunctions('firebase-admin');
admin.initializeApp({ projectId: 'demo-uttar' });
const db = admin.firestore();
const auth = admin.auth();

const FUNCTIONS_ORIGIN = 'http://127.0.0.1:5001/demo-uttar/us-central1';
const AUTH_ORIGIN = 'http://127.0.0.1:9099';

async function waitFor(label, fn, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const value = await fn();
      if (value) return value;
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  throw new Error(`Timed out waiting for ${label}${lastError ? `: ${lastError.message}` : ''}`);
}

async function idTokenFor(uid) {
  const customToken = await auth.createCustomToken(uid);
  const res = await fetch(
    `${AUTH_ORIGIN}/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=fake-api-key`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: customToken, returnSecureToken: true }),
    },
  );
  const body = await res.json();
  assert.ok(body.idToken, `sign-in failed for ${uid}: ${JSON.stringify(body)}`);
  return body.idToken;
}

async function callCallable(name, uid, data) {
  const idToken = await idTokenFor(uid);
  const res = await fetch(`${FUNCTIONS_ORIGIN}/${name}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ data }),
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}

test('social functions end-to-end (emulator)', async (t) => {
  const alice = 'alice';
  const bob = 'bob';
  const charlie = 'charlie';
  const todayKey = new Date().toISOString().slice(0, 10);

  await db.doc('config/social').set({ enabled: false, allowlistUids: [alice, bob] });
  await db.doc(`users/${alice}`).set({ leaderboard_opt_in: true, profile_picture: null });
  await db.doc(`users/${bob}`).set({ leaderboard_opt_in: true, profile_picture: null });
  await db.doc(`users/${charlie}`).set({ leaderboard_opt_in: true, profile_picture: null });

  await t.test('joinLeaderboard claims handle, code, and profile', async () => {
    const joined = await callCallable('joinLeaderboard', alice, { handle: 'alice_fit' });
    assert.equal(joined.status, 200, JSON.stringify(joined.body));
    assert.equal(joined.body.result?.handle, 'alice_fit');
    assert.equal(typeof joined.body.result?.friendCode, 'string');
    assert.equal(joined.body.result.friendCode.length, 8);

    const profile = await db.doc(`profiles/${alice}`).get();
    assert.equal(profile.exists, true);
    assert.equal(profile.data().handle, 'alice_fit');
    const handleSnap = await db.doc('handles/alice_fit').get();
    assert.equal(handleSnap.data()?.uid, alice);
    const userSnap = await db.doc(`users/${alice}`).get();
    assert.equal(userSnap.data()?.friend_code, joined.body.result.friendCode);
  });

  await t.test('second join is rejected as already-exists', async () => {
    const again = await callCallable('joinLeaderboard', alice, { handle: 'alice_other' });
    assert.notEqual(again.status, 200);
    assert.match(JSON.stringify(again.body), /already/i);
  });

  await t.test('non-allowlisted user cannot join while switch is off', async () => {
    const denied = await callCallable('joinLeaderboard', charlie, { handle: 'charlie_fit' });
    assert.notEqual(denied.status, 200);
  });

  await t.test('bob joins for later friendship flows', async () => {
    const joined = await callCallable('joinLeaderboard', bob, { handle: 'bob_fit' });
    assert.equal(joined.status, 200, JSON.stringify(joined.body));
  });

  await t.test('workout write awards XP once, replay awards nothing', async () => {
    const now = admin.firestore.Timestamp.now();
    await db.doc(`users/${alice}/workouts/w1`).set({
      duration_seconds: 600,
      target_seconds: 600,
      planned_sets: 10,
      sets: Array.from({ length: 10 }, () => ({})),
      workout_type: 'strength',
      completedAt: now,
    });
    const event = await waitFor('workout xp event', async () => {
      const snap = await db.doc(`users/${alice}/xpEvents/workout:w1`).get();
      return snap.exists ? snap.data() : null;
    });
    assert.equal(event.xp, 20);
    const user = (await db.doc(`users/${alice}`).get()).data();
    assert.equal(user.xpTotal, 20);
    assert.equal(user.level, 1);

    // Same doc updated (queue retry shape) must not double-award.
    await db.doc(`users/${alice}/workouts/w1`).set({ rating: 5 }, { merge: true });
    await new Promise((resolve) => setTimeout(resolve, 3000));
    const after = (await db.doc(`users/${alice}`).get()).data();
    assert.equal(after.xpTotal, 20);
  });

  await t.test('health log sync awards incremental steps XP only', async () => {
    await db.doc(`users/${alice}/healthLogs/${todayKey}`).set({
      steps: 5000,
      sources: { steps: 'health_connect' },
    });
    const first = await waitFor('steps xp event', async () => {
      const snap = await db.doc(`users/${alice}/xpEvents/health:${todayKey}:health:steps:xp5`).get();
      return snap.exists ? snap.data() : null;
    });
    assert.equal(first.xp, 5);

    await db.doc(`users/${alice}/healthLogs/${todayKey}`).set({
      steps: 12500,
      sources: { steps: 'health_connect' },
    }, { merge: true });
    await waitFor('steps delta xp event', async () => {
      const snap = await db.doc(`users/${alice}/xpEvents/health:${todayKey}:health:steps:xp12`).get();
      return snap.exists ? snap.data() : null;
    });
    let user = (await db.doc(`users/${alice}`).get()).data();
    assert.equal(user.xpTotal, 32);

    // Manual overwrite attempt: no further award.
    await db.doc(`users/${alice}/healthLogs/${todayKey}`).set({
      steps: 99999,
      sources: { steps: 'manual' },
    }, { merge: true });
    await new Promise((resolve) => setTimeout(resolve, 3000));
    user = (await db.doc(`users/${alice}`).get()).data();
    assert.equal(user.xpTotal, 32);
  });

  await t.test('kill switch off (allowlist cleared) stops awards', async () => {
    await db.doc('config/social').set({ enabled: false, allowlistUids: [] });
    await db.doc(`users/${alice}/workouts/w2`).set({
      duration_seconds: 600,
      target_seconds: 600,
      planned_sets: 10,
      sets: Array.from({ length: 10 }, () => ({})),
      workout_type: 'strength',
      completedAt: admin.firestore.Timestamp.now(),
    });
    await new Promise((resolve) => setTimeout(resolve, 4000));
    const event = await db.doc(`users/${alice}/xpEvents/workout:w2`).get();
    assert.equal(event.exists, false);
    const user = (await db.doc(`users/${alice}`).get()).data();
    assert.equal(user.xpTotal, 32);
  });
});
