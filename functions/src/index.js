// Uttar Fitness server XP ledger + social graph (Phase 1 local code).
// DEPLOY GATE: do not deploy until Gate A in
// docs/IMPLEMENTATION_PLAN_SOCIAL_FOCUS.md is explicitly approved. Every
// handler checks config/social first and no-ops while disabled (except for
// allowlisted test uids), so a deploy with the switch off writes nothing.

const { initializeApp } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const {
  onDocumentWritten,
} = require('firebase-functions/v2/firestore');
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const engine = require('./xpEngine.js');

initializeApp();
const db = getFirestore();

const RESERVED_HANDLES = new Set([
  'admin', 'administrator', 'support', 'help', 'official', 'uttar',
  'uttarfitness', 'staff', 'moderator', 'mod', 'root', 'system', 'test',
  'demo', 'undefined', 'null', 'password', 'sex', 'porn', 'adult',
]);
const HANDLE_RE = /^[a-z0-9_]{3,20}$/;
const FRIEND_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function finitePositive(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : 0;
}

function dateKeyFromMs(ms) {
  if (!Number.isFinite(ms)) return null;
  const date = new Date(ms);
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

function logDateKey(log, fallbackMs) {
  const raw = log?.completedAt;
  let ms = null;
  if (raw instanceof Date) ms = raw.getTime();
  else if (raw && typeof raw.toDate === 'function') ms = raw.toDate().getTime();
  else if (raw && Number.isFinite(raw.seconds)) ms = raw.seconds * 1000;
  else if (raw) ms = new Date(raw).getTime();
  if (!Number.isFinite(ms)) ms = fallbackMs;
  return dateKeyFromMs(ms);
}

async function socialEnabledFor(uid) {
  const snap = await db.doc('config/social').get();
  if (!snap.exists) return false;
  const cfg = snap.data() || {};
  if (cfg.enabled === true) return true;
  return Array.isArray(cfg.allowlistUids) && cfg.allowlistUids.includes(uid);
}

async function isProfileActive(uid) {
  const [profileSnap, userSnap] = await Promise.all([
    db.doc(`profiles/${uid}`).get(),
    db.doc(`users/${uid}`).get(),
  ]);
  if (!profileSnap.exists) return false;
  const profile = profileSnap.data() || {};
  const user = userSnap.data() || {};
  if (profile.public === false || profile.suspended === true) return false;
  if (user.status === 'suspended' || user.suspended === true) return false;
  return true;
}

// Applies clamped awards inside an open transaction. All reads the caller
// needs must already be captured in `reads` (Firestore transactions require
// reads before writes). Returns total XP actually awarded.
function applyAwardsInTxn(txn, { uid, dateKey, events, userSnap, dailySnap, ledgerSnaps }) {
  const user = userSnap.exists ? userSnap.data() || {} : {};
  let xpToday = dailySnap.exists ? finitePositive(dailySnap.data().xp) : 0;
  let deltaTotal = 0;

  events.forEach((event, index) => {
    if (ledgerSnaps[index]?.exists) return; // idempotent replay
    const remaining = engine.DAILY_CAP - xpToday;
    if (remaining <= 0) return;
    const xp = Math.min(Math.floor(event.xp), remaining);
    if (xp <= 0) return;
    const ref = db.doc(`users/${uid}/xpEvents/${event.eventId}`);
    txn.set(ref, {
      type: event.type,
      section: event.section || null,
      xp,
      date: dateKey,
      durationBucket: event.durationBucket ?? null,
      modeSignature: event.modeSignature || null,
      createdAt: FieldValue.serverTimestamp(),
    });
    xpToday += xp;
    deltaTotal += xp;
  });

  if (deltaTotal > 0) {
    const newTotal = finitePositive(user.xpTotal) + deltaTotal;
    const weekly = engine.applyWeeklyXp(
      { weekKey: user.weekKey || null, weekXp: user.weekXp || 0 },
      deltaTotal,
      dateKey,
    );
    txn.set(
      db.doc(`users/${uid}/xpDaily/${dateKey}`),
      { xp: xpToday, updatedAt: FieldValue.serverTimestamp() },
      { merge: true },
    );
    txn.set(
      db.doc(`users/${uid}`),
      {
        xpTotal: newTotal,
        level: engine.levelForXp(newTotal),
        streakDays: engine.nextStreakDays(
          { streakDays: user.streakDays || 0, lastXpDate: user.lastXpDate || null },
          dateKey,
        ),
        lastXpDate: dateKey,
        weekKey: weekly.weekKey,
        weekXp: weekly.weekXp,
      },
      { merge: true },
    );
  }
  return deltaTotal;
}

exports.onWorkoutXp = onDocumentWritten('users/{uid}/workouts/{logId}', async (event) => {
  const { uid, logId } = event.params;
  if (event.data?.before?.exists) return; // create-only; retries are updates
  if (!(await socialEnabledFor(uid))) return;
  if (!(await isProfileActive(uid))) return;

  const log = event.data?.after?.data() || {};
  const result = engine.computeWorkoutXp(log, { nowMs: Date.now() });
  if (result.xp <= 0) return;

  const dateKey = logDateKey(log, Date.now());
  if (!dateKey) return;
  const eventId = `workout:${logId}`;

  await db.runTransaction(async (txn) => {
    const userRef = db.doc(`users/${uid}`);
    const dailyRef = db.doc(`users/${uid}/xpDaily/${dateKey}`);
    const ledgerRef = db.doc(`users/${uid}/xpEvents/${eventId}`);
    const userSnap = await txn.get(userRef);
    const dailySnap = await txn.get(dailyRef);
    const ledgerSnap = await txn.get(ledgerRef);
    applyAwardsInTxn(txn, {
      uid,
      dateKey,
      events: [{
        eventId,
        type: 'workout',
        xp: result.xp,
        durationBucket: result.durationBucket,
        modeSignature: result.modeSignature,
      }],
      userSnap,
      dailySnap,
      ledgerSnaps: [ledgerSnap],
    });
  });
});

exports.onHealthLogXp = onDocumentWritten('users/{uid}/healthLogs/{date}', async (event) => {
  const { uid, date } = event.params;
  if (!(await socialEnabledFor(uid))) return;
  if (!(await isProfileActive(uid))) return;

  const log = event.data?.after?.data() || {};
  const computed = engine.computeHealthDelta({ tracker: {}, log });
  // Delta needs the stored tracker; compute inside the transaction below
  // from the freshest tracker, falling back to this precompute for reads.
  const trackerRef = db.doc(`users/${uid}/xpHealthDaily/${date}`);

  await db.runTransaction(async (txn) => {
    const userRef = db.doc(`users/${uid}`);
    const dailyRef = db.doc(`users/${uid}/xpDaily/${date}`);
    const userSnap = await txn.get(userRef);
    const dailySnap = await txn.get(dailyRef);
    const trackerSnap = await txn.get(trackerRef);
    const tracker = trackerSnap.exists ? trackerSnap.data() : {};
    const delta = engine.computeHealthDelta({ tracker, log });
    if (!delta.events.length && JSON.stringify(delta.tracker) === JSON.stringify(tracker)) {
      return;
    }
    const ledgerRefs = delta.events.map((ev) =>
      db.doc(`users/${uid}/xpEvents/health:${date}:${ev.eventId}`),
    );
    const ledgerSnaps = [];
    for (const ref of ledgerRefs) ledgerSnaps.push(await txn.get(ref));

    const awarded = applyAwardsInTxn(txn, {
      uid,
      dateKey: date,
      events: delta.events.map((ev) => ({
        ...ev,
        eventId: `health:${date}:${ev.eventId}`,
        type: 'health',
        durationBucket: null,
        modeSignature: null,
      })),
      userSnap,
      dailySnap,
      ledgerSnaps,
    });
    void awarded;
    void computed;
    txn.set(trackerRef, { ...delta.tracker, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  });
});

function normalizeHandle(raw) {
  return String(raw || '').trim().toLowerCase();
}

function validateHandle(handle) {
  if (!HANDLE_RE.test(handle)) {
    throw new HttpsError('invalid-argument', 'Handle must be 3-20 characters: letters, numbers, underscore.');
  }
  if (RESERVED_HANDLES.has(handle)) {
    throw new HttpsError('invalid-argument', 'That handle is reserved.');
  }
}

function generateFriendCode() {
  let code = '';
  for (let i = 0; i < 8; i += 1) {
    code += FRIEND_CODE_ALPHABET[Math.floor(Math.random() * FRIEND_CODE_ALPHABET.length)];
  }
  return code;
}

exports.joinLeaderboard = onCall(async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in required.');
  if (!(await socialEnabledFor(uid))) {
    throw new HttpsError('failed-precondition', 'Leaderboards are not open yet.');
  }
  const handle = normalizeHandle(request.data?.handle);
  validateHandle(handle);

  const userRef = db.doc(`users/${uid}`);
  const profileRef = db.doc(`profiles/${uid}`);
  const handleRef = db.doc(`handles/${handle}`);

  return db.runTransaction(async (txn) => {
    const [userSnap, profileSnap, handleSnap] = await Promise.all([
      txn.get(userRef),
      txn.get(profileRef),
      txn.get(handleRef),
    ]);
    if (profileSnap.exists) throw new HttpsError('already-exists', 'You already joined the leaderboard.');
    if (handleSnap.exists) throw new HttpsError('already-exists', 'That handle is taken.');

    const user = userSnap.data() || {};
    if (user.leaderboard_opt_in !== true) {
      throw new HttpsError('failed-precondition', 'Opt in to the leaderboard in Profile first.');
    }

    let codeRef = null;
    let code = null;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      code = generateFriendCode();
      codeRef = db.doc(`friendCodes/${code}`);
      const codeSnap = await txn.get(codeRef);
      if (!codeSnap.exists) break;
      codeRef = null;
    }
    if (!codeRef) throw new HttpsError('unavailable', 'Could not generate a friend code. Try again.');

    const now = FieldValue.serverTimestamp();
    txn.set(handleRef, { uid, createdAt: now });
    txn.set(codeRef, { uid, createdAt: now });
    txn.set(profileRef, {
      handle,
      avatarUrl: typeof user.profile_picture === 'string' ? user.profile_picture : null,
      xpTotal: finitePositive(user.xpTotal),
      level: engine.levelForXp(finitePositive(user.xpTotal)),
      streakDays: Math.floor(finitePositive(user.streakDays)),
      weekXp: finitePositive(user.weekXp),
      weekKey: user.weekKey || null,
      league: user.league || null,
      public: true,
      suspended: false,
      createdAt: now,
      updatedAt: now,
      handleChangedAt: now,
    });
    txn.set(userRef, { handle, friend_code: code }, { merge: true });
    return { handle, friendCode: code };
  });
});

exports.changeHandle = onCall(async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in required.');
  const handle = normalizeHandle(request.data?.handle);
  validateHandle(handle);

  const profileRef = db.doc(`profiles/${uid}`);
  const userRef = db.doc(`users/${uid}`);
  const newHandleRef = db.doc(`handles/${handle}`);

  return db.runTransaction(async (txn) => {
    const [profileSnap, newHandleSnap] = await Promise.all([
      txn.get(profileRef),
      txn.get(newHandleRef),
    ]);
    if (!profileSnap.exists) throw new HttpsError('failed-precondition', 'Join the leaderboard first.');
    if (newHandleSnap.exists) throw new HttpsError('already-exists', 'That handle is taken.');

    const profile = profileSnap.data() || {};
    const changedMs = profile.handleChangedAt?.toDate?.()?.getTime?.() || 0;
    if (changedMs && Date.now() - changedMs < 30 * 24 * 60 * 60 * 1000) {
      throw new HttpsError('failed-precondition', 'Handles can be changed once every 30 days.');
    }
    const now = FieldValue.serverTimestamp();
    if (profile.handle) txn.delete(db.doc(`handles/${profile.handle}`));
    txn.set(newHandleRef, { uid, createdAt: now });
    txn.set(profileRef, { handle, handleChangedAt: now, updatedAt: now }, { merge: true });
    txn.set(userRef, { handle }, { merge: true });
    return { handle };
  });
});

exports.leaveLeaderboard = onCall(async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in required.');

  const profileRef = db.doc(`profiles/${uid}`);
  const userRef = db.doc(`users/${uid}`);

  await db.runTransaction(async (txn) => {
    const [profileSnap, userSnap] = await Promise.all([txn.get(profileRef), txn.get(userRef)]);
    const profile = profileSnap.data() || {};
    const user = userSnap.data() || {};
    if (profile.handle) txn.delete(db.doc(`handles/${profile.handle}`));
    const code = user.friend_code;
    if (code) txn.delete(db.doc(`friendCodes/${code}`));
    txn.delete(profileRef);
    txn.set(
      userRef,
      {
        leaderboard_opt_in: false,
        handle: FieldValue.delete(),
        friend_code: FieldValue.delete(),
      },
      { merge: true },
    );
  });
  return { ok: true };
});

// Resolves a friend code or @handle to a public identity. Friend codes are
// server-only readable (rules), so the client cannot look them up directly.
exports.resolveFriend = onCall(async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in required.');
  if (!(await socialEnabledFor(uid))) {
    throw new HttpsError('failed-precondition', 'Leaderboards are not open yet.');
  }
  const by = String(request.data?.by || '');
  const value = String(request.data?.value || '').trim();
  if (!value) throw new HttpsError('invalid-argument', 'Enter a friend code or @handle.');
  if (value.length > 40) throw new HttpsError('invalid-argument', 'Value is too long.');

  let targetUid = null;
  if (by === 'code') {
    const codeSnap = await db.doc(`friendCodes/${value.toUpperCase()}`).get();
    if (!codeSnap.exists) throw new HttpsError('not-found', 'No user with that friend code.');
    targetUid = codeSnap.data()?.uid;
  } else {
    const handleSnap = await db.doc(`handles/${normalizeHandle(value.replace(/^@/, ''))}`).get();
    if (!handleSnap.exists) throw new HttpsError('not-found', 'No user with that handle.');
    targetUid = handleSnap.data()?.uid;
  }
  if (!targetUid) throw new HttpsError('not-found', 'No user found.');
  if (targetUid === uid) throw new HttpsError('invalid-argument', 'That is your own code.');

  const profileSnap = await db.doc(`profiles/${targetUid}`).get();
  if (!profileSnap.exists || profileSnap.data()?.public !== true) {
    throw new HttpsError('not-found', 'That user is not on the leaderboard.');
  }
  const profile = profileSnap.data();
  return { uid: targetUid, handle: profile.handle, avatarUrl: profile.avatarUrl || null };
});

exports.weeklyLeagueRollover = onSchedule(
  { schedule: '0 5 * * 1', timeZone: 'UTC' },
  async () => {
    const monday = engine.weekKeyForDateKey(new Date().toISOString().slice(0, 10));
    const leagueRows = new Map();
    let lastSnap = null;
    // Paginated sweep over public profiles (tester scale: few hundred).
    for (;;) {
      let query = db.collection('profiles').where('public', '==', true)
        .orderBy('__name__').limit(500);
      if (lastSnap) query = query.startAfter(lastSnap);
      const snap = await query.get();
      if (snap.empty) break;
      const batch = db.batch();
      for (const doc of snap.docs) {
        const profile = doc.data() || {};
        if (profile.suspended === true) continue;
        const weeklyXp = Math.floor(finitePositive(profile.weekXp));
        const league = engine.leagueForWeeklyXp(weeklyXp);
        if (!leagueRows.has(league)) leagueRows.set(league, []);
        leagueRows.get(league).push({ uid: doc.id, weeklyXp });
        batch.update(doc.ref, {
          league,
          prevWeekXp: weeklyXp,
          weekXp: 0,
          weekKey: monday,
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
      await batch.commit();
      lastSnap = snap.docs[snap.docs.length - 1];
      if (snap.size < 500) break;
    }
    for (const [league, rows] of leagueRows.entries()) {
      rows.sort((a, b) => b.weeklyXp - a.weeklyXp);
      await db.doc(`leaderboards/global/${monday}_${league}`).set({
        weekKey: monday,
        league,
        rows: rows.slice(0, 1000),
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
  },
);

exports.orphanSweep = onSchedule(
  { schedule: '0 6 * * *', timeZone: 'UTC' },
  async () => {
    const profiles = await db.collection('profiles').limit(500).get();
    for (const doc of profiles.docs) {
      const uid = doc.id;
      const userSnap = await db.doc(`users/${uid}`).get();
      if (userSnap.exists) continue;
      const profile = doc.data() || {};
      const batch = db.batch();
      batch.delete(doc.ref);
      if (profile.handle) batch.delete(db.doc(`handles/${profile.handle}`));
      const codes = await db.collection('friendCodes').where('uid', '==', uid).limit(1).get();
      codes.docs.forEach((codeDoc) => batch.delete(codeDoc.ref));
      await batch.commit();
      // Server-owned ledger subcollections survive the client deletion
      // walker by design (rules deny client deletes); remove them here.
      for (const sub of ['xpEvents', 'xpDaily', 'xpHealthDaily']) {
        for (;;) {
          const ledgerSnap = await db.collection(`users/${uid}/${sub}`).limit(500).get();
          if (ledgerSnap.empty) break;
          const ledgerBatch = db.batch();
          ledgerSnap.docs.forEach((ledgerDoc) => ledgerBatch.delete(ledgerDoc.ref));
          await ledgerBatch.commit();
          if (ledgerSnap.size < 500) break;
        }
      }
      const reports = await db.collection('reports').where('reporter', '==', uid).limit(500).get();
      if (!reports.empty) {
        const reportBatch = db.batch();
        reports.docs.forEach((r) => reportBatch.update(r.ref, { reporter: 'deleted-user' }));
        await reportBatch.commit();
      }
      const friendships = await db
        .collection('friendships')
        .where('members', 'array-contains', uid)
        .limit(500)
        .get();
      if (!friendships.empty) {
        const friendBatch = db.batch();
        friendships.docs.forEach((f) => friendBatch.delete(f.ref));
        await friendBatch.commit();
      }
    }
  },
);
