// Social endpoints (Option B runtime): the Cloud/Firestore logic from
// functions/src/index.js ported to Firestore REST commits. Reads are
// re-done inside every retry attempt and writes carry preconditions
// (exists / updateTime), which together give the same idempotency and
// lost-update protection the Functions transactions had.
import {
  computeWorkoutXp,
  computeHealthDelta,
  levelForXp,
  nextStreakDays,
  applyWeeklyXp,
  weekKeyForDateKey,
  leagueForWeeklyXp,
  DAILY_CAP,
} from './xpEngine.js';
import { SERVER_TIMESTAMP, FirestoreRestError } from './firestoreRest.js';

const RESERVED_HANDLES = new Set([
  'admin', 'administrator', 'support', 'help', 'official', 'uttar',
  'uttarfitness', 'staff', 'moderator', 'mod', 'root', 'system', 'test',
  'demo', 'undefined', 'null', 'password', 'sex', 'porn', 'adult',
]);
const HANDLE_RE = /^[a-z0-9_]{3,20}$/;
const FRIEND_CODE_RE = /^[A-Z0-9]{8}$/;
const FRIEND_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

function finitePositive(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : 0;
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function dateKeyFromMs(ms) {
  const date = new Date(ms);
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

function logDateKey(log, fallbackMs) {
  const raw = log?.completedAt;
  let ms = null;
  if (raw instanceof Date) ms = raw.getTime();
  else if (raw && typeof raw === 'object' && typeof raw.toDate === 'function') ms = raw.toDate().getTime();
  else if (raw && Number.isFinite(raw.seconds)) ms = raw.seconds * 1000;
  else if (raw) ms = new Date(raw).getTime();
  if (!Number.isFinite(ms)) ms = fallbackMs;
  return dateKeyFromMs(ms);
}

function isPreconditionFailure(error) {
  return (
    error instanceof FirestoreRestError &&
    (error.rpcStatus === 'FAILED_PRECONDITION' || error.rpcStatus === 'ABORTED')
  );
}

function normalizeHandle(raw) {
  return String(raw || '').trim().toLowerCase();
}

function validateHandle(handle) {
  if (!HANDLE_RE.test(handle)) return 'Handle must be 3-20 characters: letters, numbers, underscore.';
  if (RESERVED_HANDLES.has(handle)) return 'That handle is reserved.';
  return null;
}

function generateFriendCode() {
  let code = '';
  for (let i = 0; i < 8; i += 1) {
    code += FRIEND_CODE_ALPHABET[Math.floor(Math.random() * FRIEND_CODE_ALPHABET.length)];
  }
  return code;
}

export function createSocialHandlers(client) {
  async function socialEnabledFor(uid) {
    const snap = await client.getDoc('config/social');
    if (!snap.exists) return false;
    const cfg = snap.data || {};
    if (cfg.enabled === true) return true;
    return Array.isArray(cfg.allowlistUids) && cfg.allowlistUids.includes(uid);
  }

  async function getActiveProfile(uid) {
    const [profileSnap, userSnap] = await Promise.all([
      client.getDoc(`profiles/${uid}`),
      client.getDoc(`users/${uid}`),
    ]);
    if (!profileSnap.exists) return null;
    const profile = profileSnap.data || {};
    const user = userSnap.data || {};
    if (profile.public === false || profile.suspended === true) return null;
    if (user.status === 'suspended' || user.suspended === true) return null;
    return { profile, user, profileSnap, userSnap };
  }

  // Drives one optimistic-concurrency attempt loop. `attempt()` performs
  // fresh reads and returns { writes, result } or { result } for no-op.
  async function commitWithRetry(attempt, maxRetries = 3) {
    let lastError = null;
    for (let i = 0; i < maxRetries; i += 1) {
      const outcome = await attempt();
      if (!outcome?.writes?.length) return outcome?.result;
      try {
        await client.commit(outcome.writes);
        return outcome.result;
      } catch (error) {
        lastError = error;
        if (!isPreconditionFailure(error) || i === maxRetries - 1) throw error;
      }
    }
    throw lastError;
  }

  function awardWrites({ uid, dateKey, events, userSnap, dailySnap, ledgerSnaps, profileSnap }) {
    const user = userSnap.exists ? userSnap.data || {} : {};
    let xpToday = dailySnap.exists ? finitePositive(dailySnap.data.xp) : 0;
    let deltaTotal = 0;
    const writes = [];

    events.forEach((event, index) => {
      if (ledgerSnaps[index]?.exists) return;
      const remaining = DAILY_CAP - xpToday;
      if (remaining <= 0) return;
      const xp = Math.min(Math.floor(event.xp), remaining);
      if (xp <= 0) return;
      writes.push({
        op: 'create',
        path: `users/${uid}/xpEvents/${event.eventId}`,
        precondition: { exists: false },
        fields: {
          type: event.type,
          section: event.section || null,
          xp,
          date: dateKey,
          durationBucket: event.durationBucket ?? null,
          modeSignature: event.modeSignature || null,
          createdAt: SERVER_TIMESTAMP,
        },
      });
      xpToday += xp;
      deltaTotal += xp;
    });

    if (deltaTotal > 0) {
      const newTotal = finitePositive(user.xpTotal) + deltaTotal;
      const weekly = applyWeeklyXp(
        { weekKey: user.weekKey || null, weekXp: user.weekXp || 0 },
        deltaTotal,
        dateKey,
      );
      writes.push({
        op: dailySnap.exists ? 'update' : 'create',
        path: `users/${uid}/xpDaily/${dateKey}`,
        precondition: dailySnap.exists
          ? { updateTime: dailySnap.updateTime }
          : { exists: false },
        fields: { xp: xpToday, updatedAt: SERVER_TIMESTAMP },
        mask: ['xp', 'updatedAt'],
      });
      const streakDays = nextStreakDays(
        { streakDays: user.streakDays || 0, lastXpDate: user.lastXpDate || null },
        dateKey,
      );
      writes.push({
        op: 'update',
        path: `users/${uid}`,
        precondition: { updateTime: userSnap.updateTime },
        mask: ['xpTotal', 'level', 'streakDays', 'lastXpDate', 'weekKey', 'weekXp'],
        fields: {
          xpTotal: newTotal,
          level: levelForXp(newTotal),
          streakDays,
          lastXpDate: dateKey,
          weekKey: weekly.weekKey,
          weekXp: weekly.weekXp,
        },
      });
      // Mirror the headline totals onto the public profile so friends/
      // global views (which read profiles) stay live instead of showing
      // join-time snapshots forever.
      if (profileSnap?.exists) {
        writes.push({
          op: 'update',
          path: `profiles/${uid}`,
          precondition: { updateTime: profileSnap.updateTime },
          mask: ['xpTotal', 'level', 'streakDays', 'weekXp', 'weekKey'],
          fields: {
            xpTotal: newTotal,
            level: levelForXp(newTotal),
            streakDays,
            weekXp: weekly.weekXp,
            weekKey: weekly.weekKey,
          },
        });
      }
    }
    return { writes, deltaTotal };
  }

  async function awardWorkout(uid, body) {
    const logId = String(body?.logId || '');
    if (!logId || logId.length > 200) {
      return { status: 400, body: { error: 'logId is required' } };
    }
    if (!(await socialEnabledFor(uid))) return { status: 200, body: { awarded: 0, reason: 'disabled' } };
    if (!(await getActiveProfile(uid))) return { status: 200, body: { awarded: 0, reason: 'not_joined' } };

    return commitWithRetry(async () => {
      const logSnap = await client.getDoc(`users/${uid}/workouts/${logId}`);
      if (!logSnap.exists) {
        return { result: { status: 404, body: { error: 'Workout log not found' } } };
      }
      const log = logSnap.data || {};
      const result = computeWorkoutXp(log, { nowMs: Date.now() });
      if (result.xp <= 0) return { result: { status: 200, body: { awarded: 0, reason: result.reason } } };
      const dateKey = logDateKey(log, Date.now());
      const eventId = `workout:${logId}`;
      const [userSnap, dailySnap, ledgerSnap, profileSnap] = await Promise.all([
        client.getDoc(`users/${uid}`),
        client.getDoc(`users/${uid}/xpDaily/${dateKey}`),
        client.getDoc(`users/${uid}/xpEvents/${eventId}`),
        client.getDoc(`profiles/${uid}`),
      ]);
      if (ledgerSnap.exists) return { result: { status: 200, body: { awarded: 0, reason: 'already_awarded' } } };
      const { writes, deltaTotal } = awardWrites({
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
        profileSnap,
      });
      return { writes, result: { status: 200, body: { awarded: deltaTotal } } };
    });
  }

  async function awardHealth(uid, body) {
    const date = String(body?.date || '');
    if (!DATE_KEY_RE.test(date)) {
      return { status: 400, body: { error: 'date (yyyy-mm-dd) is required' } };
    }
    if (!(await socialEnabledFor(uid))) return { status: 200, body: { awarded: 0, reason: 'disabled' } };
    if (!(await getActiveProfile(uid))) return { status: 200, body: { awarded: 0, reason: 'not_joined' } };

    return commitWithRetry(async () => {
      const [logSnap, trackerSnap] = await Promise.all([
        client.getDoc(`users/${uid}/healthLogs/${date}`),
        client.getDoc(`users/${uid}/xpHealthDaily/${date}`),
      ]);
      if (!logSnap.exists) {
        return { result: { status: 404, body: { error: 'Health log not found' } } };
      }
      const tracker = trackerSnap.exists ? trackerSnap.data : {};
      const delta = computeHealthDelta({ tracker, log: logSnap.data || {} });
      const trackerChanged =
        JSON.stringify(delta.tracker) !== JSON.stringify(tracker);
      const [userSnap, dailySnap, profileSnap] = await Promise.all([
        client.getDoc(`users/${uid}`),
        client.getDoc(`users/${uid}/xpDaily/${date}`),
        client.getDoc(`profiles/${uid}`),
      ]);
      const events = delta.events.map((ev) => ({
        ...ev,
        eventId: `health:${date}:${ev.eventId}`,
        type: 'health',
        durationBucket: null,
        modeSignature: null,
      }));
      const ledgerSnaps = [];
      for (const ev of events) {
        ledgerSnaps.push(await client.getDoc(`users/${uid}/xpEvents/${ev.eventId}`));
      }
      const { writes, deltaTotal } = awardWrites({
        uid,
        dateKey: date,
        events,
        userSnap,
        dailySnap,
        ledgerSnaps,
        profileSnap,
      });
      if (trackerChanged) {
        writes.push({
          op: trackerSnap.exists ? 'update' : 'create',
          path: `users/${uid}/xpHealthDaily/${date}`,
          precondition: trackerSnap.exists
            ? { updateTime: trackerSnap.updateTime }
            : { exists: false },
          mask: [
            'stepsAwardedTo', 'distanceAwardedTo', 'caloriesAwardedTo',
            'sleepEvaluated', 'xpBySection', 'updatedAt',
          ],
          fields: { ...delta.tracker, updatedAt: SERVER_TIMESTAMP },
        });
      }
      return { writes, result: { status: 200, body: { awarded: deltaTotal } } };
    });
  }

  async function joinLeaderboard(uid, body) {
    if (!(await socialEnabledFor(uid))) {
      return { status: 403, body: { error: 'Leaderboards are not open yet.', code: 'failed-precondition' } };
    }
    const handle = normalizeHandle(body?.handle);
    const handleError = validateHandle(handle);
    if (handleError) return { status: 400, body: { error: handleError, code: 'invalid-argument' } };

    return commitWithRetry(async () => {
      const [userSnap, profileSnap, handleSnap] = await Promise.all([
        client.getDoc(`users/${uid}`),
        client.getDoc(`profiles/${uid}`),
        client.getDoc(`handles/${handle}`),
      ]);
      if (profileSnap.exists) {
        return { result: { status: 409, body: { error: 'You already joined the leaderboard.', code: 'already-exists' } } };
      }
      if (handleSnap.exists) {
        return { result: { status: 409, body: { error: 'That handle is taken.', code: 'already-exists' } } };
      }
      const user = userSnap.data || {};
      if (user.leaderboard_opt_in !== true) {
        return { result: { status: 422, body: { error: 'Opt in to the leaderboard in Profile first.', code: 'failed-precondition' } } };
      }
      const code = generateFriendCode();
      const codeSnap = await client.getDoc(`friendCodes/${code}`);
      if (codeSnap.exists) {
        // Rare collision: return no writes so the retry loop regenerates.
        throw new FirestoreRestError('friend code collision', { rpcStatus: 'FAILED_PRECONDITION' });
      }
      const now = SERVER_TIMESTAMP;
      const writes = [
        {
          op: 'create', path: `handles/${handle}`, precondition: { exists: false },
          fields: { uid, createdAt: now },
        },
        {
          op: 'create', path: `friendCodes/${code}`, precondition: { exists: false },
          fields: { uid, createdAt: now },
        },
        {
          op: 'create', path: `profiles/${uid}`, precondition: { exists: false },
          fields: {
            handle,
            avatarUrl: typeof user.profile_picture === 'string' ? user.profile_picture : null,
            xpTotal: finitePositive(user.xpTotal),
            level: levelForXp(finitePositive(user.xpTotal)),
            streakDays: Math.floor(finitePositive(user.streakDays)),
            weekXp: finitePositive(user.weekXp),
            weekKey: user.weekKey || null,
            league: user.league || null,
            public: true,
            suspended: false,
            createdAt: now,
            updatedAt: now,
            handleChangedAt: now,
          },
        },
        {
          op: 'update', path: `users/${uid}`,
          precondition: { updateTime: userSnap.updateTime },
          mask: ['handle', 'friend_code'],
          fields: { handle, friend_code: code },
        },
      ];
      return { writes, result: { status: 200, body: { handle, friendCode: code } } };
    }, 5);
  }

  async function changeHandle(uid, body) {
    const handle = normalizeHandle(body?.handle);
    const handleError = validateHandle(handle);
    if (handleError) return { status: 400, body: { error: handleError, code: 'invalid-argument' } };

    return commitWithRetry(async () => {
      const [profileSnap, newHandleSnap] = await Promise.all([
        client.getDoc(`profiles/${uid}`),
        client.getDoc(`handles/${handle}`),
      ]);
      if (!profileSnap.exists) {
        return { result: { status: 422, body: { error: 'Join the leaderboard first.', code: 'failed-precondition' } } };
      }
      if (newHandleSnap.exists) {
        return { result: { status: 409, body: { error: 'That handle is taken.', code: 'already-exists' } } };
      }
      const profile = profileSnap.data || {};
      const changedMs = profile.handleChangedAt ? new Date(profile.handleChangedAt).getTime() : 0;
      if (changedMs && Date.now() - changedMs < 30 * 24 * 60 * 60 * 1000) {
        return { result: { status: 422, body: { error: 'Handles can be changed once every 30 days.', code: 'failed-precondition' } } };
      }
      const now = SERVER_TIMESTAMP;
      const writes = [];
      if (profile.handle) {
        writes.push({
          op: 'delete', path: `handles/${profile.handle}`, precondition: { exists: true },
        });
      }
      writes.push(
        {
          op: 'create', path: `handles/${handle}`, precondition: { exists: false },
          fields: { uid, createdAt: now },
        },
        {
          op: 'update', path: `profiles/${uid}`,
          precondition: { updateTime: profileSnap.updateTime },
          mask: ['handle', 'handleChangedAt', 'updatedAt'],
          fields: { handle, handleChangedAt: now, updatedAt: now },
        },
        {
          op: 'update', path: `users/${uid}`,
          mask: ['handle'],
          fields: { handle },
        },
      );
      return { writes, result: { status: 200, body: { handle } } };
    });
  }

  async function leaveLeaderboard(uid) {
    return commitWithRetry(async () => {
      const [profileSnap, userSnap] = await Promise.all([
        client.getDoc(`profiles/${uid}`),
        client.getDoc(`users/${uid}`),
      ]);
      const profile = profileSnap.data || {};
      const user = userSnap.data || {};
      const writes = [];
      if (profileSnap.exists) {
        writes.push({
          op: 'delete', path: `profiles/${uid}`, precondition: { exists: true },
        });
      }
      if (profile.handle) {
        writes.push({ op: 'delete', path: `handles/${profile.handle}`, precondition: { exists: true } });
      }
      if (user.friend_code) {
        writes.push({ op: 'delete', path: `friendCodes/${user.friend_code}`, precondition: { exists: true } });
      }
      writes.push({
        op: 'update', path: `users/${uid}`,
        precondition: { updateTime: userSnap.updateTime },
        mask: ['leaderboard_opt_in', 'handle', 'friend_code'],
        fields: { leaderboard_opt_in: false },
      });
      return { writes, result: { status: 200, body: { ok: true } } };
    });
  }

  async function resolveFriend(uid, body) {
    if (!(await socialEnabledFor(uid))) {
      return { status: 403, body: { error: 'Leaderboards are not open yet.', code: 'failed-precondition' } };
    }
    const by = String(body?.by || '');
    const value = String(body?.value || '').trim();
    if (!value || value.length > 40) {
      return { status: 400, body: { error: 'Enter a friend code or @handle.', code: 'invalid-argument' } };
    }
    let targetUid = null;
    if (by === 'code') {
      const code = value.toUpperCase();
      // Validate before it reaches a document path: the REST client does not
      // escape slashes, so unvalidated input could probe other collections.
      if (!FRIEND_CODE_RE.test(code)) {
        return { status: 400, body: { error: 'Friend codes are 8 letters or numbers.', code: 'invalid-argument' } };
      }
      const snap = await client.getDoc(`friendCodes/${code}`);
      if (!snap.exists) return { status: 404, body: { error: 'No user with that friend code.', code: 'not-found' } };
      targetUid = snap.data?.uid;
    } else if (by === 'handle') {
      const handle = normalizeHandle(value.replace(/^@/, ''));
      const handleError = validateHandle(handle);
      if (handleError) return { status: 400, body: { error: handleError, code: 'invalid-argument' } };
      const snap = await client.getDoc(`handles/${handle}`);
      if (!snap.exists) return { status: 404, body: { error: 'No user with that handle.', code: 'not-found' } };
      targetUid = snap.data?.uid;
    } else {
      return { status: 400, body: { error: 'Search by code or handle.', code: 'invalid-argument' } };
    }
    if (!targetUid) return { status: 404, body: { error: 'No user found.', code: 'not-found' } };
    if (targetUid === uid) {
      return { status: 400, body: { error: 'That is your own code.', code: 'invalid-argument' } };
    }
    const profileSnap = await client.getDoc(`profiles/${targetUid}`);
    if (!profileSnap.exists || profileSnap.data?.public !== true) {
      return { status: 404, body: { error: 'That user is not on the leaderboard.', code: 'not-found' } };
    }
    const profile = profileSnap.data || {};
    return { status: 200, body: { uid: targetUid, handle: profile.handle, avatarUrl: profile.avatarUrl || null } };
  }

  // Server-side friend requests: resolution + pair creation in one call.
  // Clients no longer probe/create friendships docs directly — a lite-SDK
  // cached "exists" on a missing pair once produced false "already exists"
  // answers after account switches. Idempotent: an existing pending or
  // accepted pair is reported, never duplicated; a declined/removed pair
  // is reset to pending with the caller as requester.
  async function sendFriendRequest(uid, body) {
    const resolved = await resolveFriend(uid, body);
    if (resolved.status !== 200) return resolved;
    const targetUid = resolved.body.uid;
    const pairId = [uid, targetUid].sort().join('_');
    const path = `friendships/${pairId}`;
    const base = {
      ok: true, pairId, targetUid, targetHandle: resolved.body.handle || null,
    };
    return commitWithRetry(async () => {
      const snap = await client.getDoc(path);
      if (!snap.exists) {
        return {
          writes: [{
            op: 'create', path, precondition: { exists: false },
            fields: {
              members: [uid, targetUid].sort(),
              requester: uid,
              status: 'pending',
              createdAt: SERVER_TIMESTAMP,
              updatedAt: SERVER_TIMESTAMP,
            },
          }],
          result: { status: 200, body: { ...base, status: 'pending', created: true } },
        };
      }
      const current = snap.data?.status;
      if (current === 'declined' || current === 'removed') {
        return {
          writes: [{
            op: 'update', path,
            precondition: { updateTime: snap.updateTime },
            mask: ['status', 'requester', 'updatedAt'],
            fields: { status: 'pending', requester: uid, updatedAt: SERVER_TIMESTAMP },
          }],
          result: { status: 200, body: { ...base, status: 'pending', reset: true } },
        };
      }
      return {
        result: {
          status: 200,
          body: { ...base, status: current || 'pending', alreadyExists: true },
        },
      };
    });
  }

  async function handleSocial(pathname, body, uid) {
    try {
      if (pathname.endsWith('/award-after-write')) {
        return body?.kind === 'health' ? await awardHealth(uid, body) : await awardWorkout(uid, body);
      }
      if (pathname.endsWith('/join')) return await joinLeaderboard(uid, body);
      if (pathname.endsWith('/change-handle')) return await changeHandle(uid, body);
      if (pathname.endsWith('/leave')) return await leaveLeaderboard(uid);
      if (pathname.endsWith('/resolve-friend')) return await resolveFriend(uid, body);
      if (pathname.endsWith('/friend-request')) return await sendFriendRequest(uid, body);
      return { status: 404, body: { error: 'Unknown social endpoint' } };
    } catch (error) {
      if (error instanceof FirestoreRestError) {
        return { status: 502, body: { error: 'Social service unavailable', code: 'unavailable' } };
      }
      throw error;
    }
  }

  async function weeklyRollover(nowMs = Date.now()) {
    const monday = weekKeyForDateKey(dateKeyFromMs(nowMs));
    const leagueRows = new Map();
    let startAfterName = null;
    for (;;) {
      const docs = await client.runQuery('profiles', {
        filters: [{ field: 'public', op: '==', value: true }],
        orderByName: true,
        limit: 500,
        startAfterName,
      });
      if (!docs.length) break;
      const writes = [];
      for (const doc of docs) {
        const profile = doc.data || {};
        if (profile.suspended === true) continue;
        // Idempotency: a profile already stamped with this Monday has been
        // rolled (or earned XP since 00:00 UTC). Re-running the cron must not
        // zero the new week's XP or drop everyone back to Bronze.
        if (profile.weekKey === monday) continue;
        // Live XP lives on users/{uid}; older profiles only hold a
        // join-time snapshot. Prefer the users doc total when it carries
        // a weekKey, and sync headline totals back onto the profile.
        const uid = doc.path.split('/').pop();
        const userSnap = await client.getDoc(`users/${uid}`);
        const userData = userSnap.exists ? (userSnap.data || {}) : {};
        const weeklyXp = Math.floor(
          typeof userData.weekKey === 'string' && userData.weekKey !== monday
            ? finitePositive(userData.weekXp)
            : finitePositive(profile.weekXp),
        );
        const xpTotal = finitePositive(userData.xpTotal ?? profile.xpTotal);
        const league = leagueForWeeklyXp(weeklyXp);
        if (!leagueRows.has(league)) leagueRows.set(league, []);
        leagueRows.get(league).push({ uid: doc.path.split('/').pop(), weeklyXp });
        writes.push({
          op: 'update',
          path: doc.path,
          precondition: { updateTime: doc.updateTime },
          mask: ['league', 'prevWeekXp', 'weekXp', 'weekKey', 'xpTotal', 'level', 'streakDays', 'updatedAt'],
          fields: {
            league,
            prevWeekXp: weeklyXp,
            weekXp: 0,
            weekKey: monday,
            xpTotal,
            level: levelForXp(xpTotal),
            streakDays: Math.floor(finitePositive(userData.streakDays ?? profile.streakDays)),
            updatedAt: SERVER_TIMESTAMP,
          },
        });
      }
      for (let i = 0; i < writes.length; i += 400) {
        const chunk = writes.slice(i, i + 400);
        try {
          await client.commit(chunk);
        } catch (error) {
          if (!isPreconditionFailure(error)) throw error;
          // A profile changed between read and write (XP award, join). Retry
          // those docs individually from a fresh read instead of aborting the
          // whole rollover; profiles that already rolled this week are skipped.
          for (const write of chunk) {
            await commitWithRetry(async () => {
              const fresh = await client.getDoc(write.path);
              if (!fresh.exists) return { result: null };
              if (fresh.data?.weekKey === monday) return { result: null };
              return {
                writes: [{ ...write, precondition: { updateTime: fresh.updateTime } }],
                result: null,
              };
            });
          }
        }
      }
      startAfterName = docs[docs.length - 1].name;
      if (docs.length < 500) break;
    }
    for (const [league, rows] of leagueRows.entries()) {
      rows.sort((a, b) => b.weeklyXp - a.weeklyXp);
      await client.commit([{
        op: 'update',
        path: `leaderboards/${monday}_${league}`,
        mask: ['weekKey', 'league', 'rows', 'updatedAt'],
        fields: {
          weekKey: monday,
          league,
          rows: rows.slice(0, 1000),
          updatedAt: SERVER_TIMESTAMP,
        },
      }]);
    }
    return { monday, leagues: leagueRows.size };
  }

  async function deletePathsInChunks(paths) {
    for (let i = 0; i < paths.length; i += 400) {
      await client.commit(paths.slice(i, i + 400).map((path) => ({ op: 'delete', path })));
    }
  }

  async function orphanSweep() {
    let startAfterName = null;
    for (;;) {
      const docs = await client.runQuery('profiles', {
        orderByName: true,
        limit: 500,
        startAfterName,
      });
      if (!docs.length) break;
      for (const doc of docs) {
        const uid = doc.path.split('/').pop();
        const userSnap = await client.getDoc(`users/${uid}`);
        if (userSnap.exists) continue;
        const profile = doc.data || {};
        const deletePaths = [doc.path];
        if (profile.handle) deletePaths.push(`handles/${profile.handle}`);
        const codes = await client.runQuery('friendCodes', {
          filters: [{ field: 'uid', op: '==', value: uid }],
          limit: 5,
        });
        codes.forEach((codeDoc) => deletePaths.push(codeDoc.path));
        const friendships = await client.runQuery('friendships', {
          filters: [{ field: 'members', op: 'array-contains', value: uid }],
          limit: 500,
        });
        friendships.forEach((pair) => deletePaths.push(pair.path));
        for (const sub of ['xpEvents', 'xpDaily', 'xpHealthDaily']) {
          const entries = await client.runQuery(sub, { parentPath: `users/${uid}`, limit: 500 });
          entries.forEach((entry) => deletePaths.push(entry.path));
        }
        await deletePathsInChunks(deletePaths);
        const reports = await client.runQuery('reports', {
          filters: [{ field: 'reporter', op: '==', value: uid }],
          limit: 500,
        });
        if (reports.length) {
          await client.commit(reports.map((report) => ({
            op: 'update',
            path: report.path,
            precondition: { updateTime: report.updateTime },
            mask: ['reporter'],
            fields: { reporter: 'deleted-user' },
          })));
        }
      }
      startAfterName = docs[docs.length - 1].name;
      if (docs.length < 500) break;
    }
  }

  return { handleSocial, weeklyRollover, orphanSweep };
}
