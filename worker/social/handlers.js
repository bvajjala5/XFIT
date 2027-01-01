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
import {
  HABITS_XP,
  WEEKLY_CHALLENGE_XP,
  GROUP_CHALLENGE_XP,
  habitsEventId,
  groupChallengeEventId,
  habitsEligibility,
  weekStartForDateKey,
  weekDates,
  isValidDateKey,
  isChallengeIdForWeek,
  challengeEventId,
  evaluateWeeklyChallenge,
  normalizeTzOffsetMinutes,
  countedWorkoutLogs,
} from './weeklyChallenges.js';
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
    (error.rpcStatus === 'FAILED_PRECONDITION' || error.rpcStatus === 'ABORTED' || error.rpcStatus === 'ALREADY_EXISTS')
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

export function createSocialHandlers(client, { now = Date.now } = {}) {
  function recentLocalDate(date, offset) {
    const today = now() + normalizeTzOffsetMinutes(offset) * 60000;
    return isValidDateKey(date) && date <= dateKeyFromMs(today)
      && date >= dateKeyFromMs(today - 7 * 86400000);
  }

  async function socialEnabledFor(uid) {
    const snap = await client.getDoc('config/social');
    if (!snap.exists) return false;
    const cfg = snap.data || {};
    if (cfg.enabled === true) return true;
    return Array.isArray(cfg.allowlistUids) && cfg.allowlistUids.includes(uid);
  }

  function activeAccount(profileSnap, userSnap) {
    const profile = profileSnap.data || {};
    const user = userSnap.data || {};
    return profileSnap.exists && userSnap.exists && profile.public !== false && profile.suspended !== true
      && user.status !== 'suspended' && user.suspended !== true;
  }

  async function getActiveProfile(uid) {
    const [profileSnap, userSnap] = await Promise.all([
      client.getDoc(`profiles/${uid}`),
      client.getDoc(`users/${uid}`),
    ]);
    if (!activeAccount(profileSnap, userSnap)) return null;
    return { profile: profileSnap.data || {}, user: userSnap.data || {}, profileSnap, userSnap };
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
      // An offline retry can arrive after a newer award. Never roll back
      // the current leaderboard week or the latest streak date.
      const weekly = user.weekKey > weekKeyForDateKey(dateKey) ? user : applyWeeklyXp(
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
      const streakDays = user.lastXpDate > dateKey ? finitePositive(user.streakDays) : nextStreakDays(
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
          lastXpDate: user.lastXpDate > dateKey ? user.lastXpDate : dateKey,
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
      const utcDay = logDateKey(log, now());
      const dateKey = isValidDateKey(log.local_date)
        && Math.abs(Date.parse(log.local_date) - Date.parse(utcDay)) <= 86400000
        ? log.local_date : utcDay;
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

  const WEEKDAY_KEYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

  function weekdayKeyForDateKey(dateKey) {
    const [year, month, day] = String(dateKey).split('-').map(Number);
    return WEEKDAY_KEYS[new Date(year, month - 1, day).getDay()];
  }

  async function readEntries(collection, parentPath) {
    const rows = [];
    let startAfterName = null;
    for (;;) {
      const page = await client.runQuery(collection, {
        parentPath, limit: 500, orderByName: true, startAfterName,
      });
      rows.push(...page);
      if (page.length < 500) return rows;
      const cursor = page.at(-1)?.name;
      if (!cursor || cursor === startAfterName) throw new Error('Missing Firestore page cursor');
      startAfterName = cursor;
    }
  }

  async function countedWorkoutLogsFor(uid, tzOffsetMinutes) {
    const rows = await readEntries('workouts', `users/${uid}`);
    const entries = rows.map(row => ({ id: row.path.split('/').pop(), data: row.data }));
    return countedWorkoutLogs(entries, { uid, tzOffsetMinutes });
  }

  // Daily habits bonus: one award per local date once the workout (unless the
  // plan says rest), check-in and meal are all present. The worker re-reads
  // every document; the client only names the date.
  async function awardHabits(uid, body) {
    const date = String(body?.date || '');
    if (!recentLocalDate(date, body?.tzOffsetMinutes)) {
      return { status: 400, body: { error: 'date (yyyy-mm-dd) is required' } };
    }
    // Local-day hint only (see normalizeTzOffsetMinutes); the award decision
    // below is still made from the documents the worker reads itself.
    const tzOffsetMinutes = normalizeTzOffsetMinutes(body?.tzOffsetMinutes);
    if (!(await socialEnabledFor(uid))) return { status: 200, body: { awarded: 0, reason: 'disabled' } };

    return commitWithRetry(async () => {
      const eventId = habitsEventId(date);
      const [checkinSnap, scheduleSnap, mealEntries, userSnap, dailySnap, ledgerSnap, profileSnap] =
        await Promise.all([
          client.getDoc(`users/${uid}/checkins/${date}`),
          client.getDoc(`users/${uid}/schedule/${weekdayKeyForDateKey(date)}`),
          client.runQuery('entries', { parentPath: `users/${uid}/foodLogs/${date}`, limit: 1 }),
          client.getDoc(`users/${uid}`),
          client.getDoc(`users/${uid}/xpDaily/${date}`),
          client.getDoc(`users/${uid}/xpEvents/${eventId}`),
          client.getDoc(`profiles/${uid}`),
        ]);
      if (!activeAccount(profileSnap, userSnap) || userSnap.data?.leaderboard_opt_in === false) {
        return { result: { status: 200, body: { awarded: 0, reason: 'not_joined' } } };
      }
      if (ledgerSnap.exists) return { result: { status: 200, body: { awarded: 0, reason: 'already_awarded' } } };

      const schedule = scheduleSnap.exists ? scheduleSnap.data || {} : {};
      const restDay = schedule.workout_id !== 'locked-in' && schedule.is_rest_day === true;
      // Most saves are only the first task of the day. Avoid a workout
      // history read when the other required documents are absent.
      if (!checkinSnap.exists && !mealEntries.length) {
        return { result: { status: 200, body: { awarded: 0, reason: 'incomplete', missing: ['checkin', 'meal'] } } };
      }
      const workoutLogged = !restDay && (await countedWorkoutLogsFor(uid, tzOffsetMinutes))
        .some((log) => log.dateKey === date);
      const eligibility = habitsEligibility({
        workoutLogged,
        restDay,
        checkinExists: checkinSnap.exists,
        mealLogged: mealEntries.length > 0,
      });
      if (!eligibility.eligible) {
        return {
          result: {
            status: 200,
            body: { awarded: 0, reason: 'incomplete', missing: eligibility.missing },
          },
        };
      }

      const { writes, deltaTotal } = awardWrites({
        uid,
        dateKey: date,
        events: [{ eventId, type: 'habits', section: null, xp: HABITS_XP }],
        userSnap,
        dailySnap,
        ledgerSnaps: [ledgerSnap],
        profileSnap,
      });
      return { writes, result: { status: 200, body: { awarded: deltaTotal } } };
    });
  }

  // Weekly challenge bonus: the client names a local date and the challenge it
  // selected. The worker derives the week from that date, checks the saved
  // selection for the same week, and counts the progress itself.
  async function awardWeeklyChallenge(uid, body) {
    const date = String(body?.date || '');
    const challengeId = String(body?.challengeId || '');
    if (!recentLocalDate(date, body?.tzOffsetMinutes)) {
      return { status: 400, body: { error: 'date (yyyy-mm-dd) is required' } };
    }
    const weekStart = weekStartForDateKey(date);
    if (!isChallengeIdForWeek(challengeId, weekStart)) {
      return { status: 400, body: { error: 'Unknown challenge for this week', code: 'invalid-argument' } };
    }
    // Local-day hint only; totals below are counted from stored documents.
    const tzOffsetMinutes = normalizeTzOffsetMinutes(body?.tzOffsetMinutes);
    if (!(await socialEnabledFor(uid))) return { status: 200, body: { awarded: 0, reason: 'disabled' } };

    return commitWithRetry(async () => {
      const eventId = challengeEventId(weekStart, challengeId);
      const [userSnap, dailySnap, ledgerSnap, profileSnap] = await Promise.all([
        client.getDoc(`users/${uid}`),
        client.getDoc(`users/${uid}/xpDaily/${date}`),
        client.getDoc(`users/${uid}/xpEvents/${eventId}`),
        client.getDoc(`profiles/${uid}`),
      ]);
      if (!activeAccount(profileSnap, userSnap) || userSnap.data?.leaderboard_opt_in === false) {
        return { result: { status: 200, body: { awarded: 0, reason: 'not_joined' } } };
      }
      if (ledgerSnap.exists) return { result: { status: 200, body: { awarded: 0, reason: 'already_awarded' } } };

      const selection = userSnap.exists ? userSnap.data?.weekly_challenges : null;
      const selected = selection
        && selection.week === weekStart
        && Array.isArray(selection.ids)
        && selection.ids.includes(challengeId);
      if (!selected) {
        return { result: { status: 200, body: { awarded: 0, reason: 'not_selected' } } };
      }

      const dates = weekDates(weekStart, date);
      const logs = challengeId === 'meals' || challengeId === 'checkins'
        ? []
        : await countedWorkoutLogsFor(uid, tzOffsetMinutes);
      const inWeek = logs.filter((log) => dates.includes(log.dateKey));
      const totals = {};
      if (challengeId === 'workouts') {
        totals.workouts = inWeek.length;
      } else if (challengeId === 'run') {
        totals.run = inWeek.reduce((sum, log) => {
          if (log.data?.type !== 'run' && log.data?.workout_type !== 'run') return sum;
          const distance = Number(log.data?.distance);
          return sum + (Number.isFinite(distance) && distance > 0 ? distance : 0);
        }, 0);
      } else if (challengeId === 'days') {
        totals.days = new Set(inWeek.map((log) => log.dateKey)).size;
      } else if (challengeId === 'minutes') {
        totals.minutes = Math.floor(inWeek.reduce((sum, log) => {
          const seconds = Number(log.data?.duration_seconds ?? log.data?.duration ?? log.data?.elapsed);
          return sum + (Number.isFinite(seconds) && seconds > 0 ? seconds : 0);
        }, 0) / 60);
      } else if (challengeId === 'meals') {
        let meals = 0;
        for (const day of dates) {
          const entries = await readEntries('entries', `users/${uid}/foodLogs/${day}`);
          const types = new Set(entries
            .map((entry) => entry.data?.mealType)
            .filter((type) => typeof type === 'string' && type.length > 0));
          meals += types.size;
        }
        totals.meals = meals;
      } else if (challengeId === 'checkins') {
        let checkins = 0;
        for (const day of dates) {
          const snap = await client.getDoc(`users/${uid}/checkins/${day}`);
          if (snap.exists) checkins += 1;
        }
        totals.checkins = checkins;
      }

      const evaluation = evaluateWeeklyChallenge(challengeId, totals);
      if (!evaluation.met) {
        return {
          result: {
            status: 200,
            body: { awarded: 0, reason: 'incomplete', value: evaluation.value, target: evaluation.target },
          },
        };
      }

      const { writes, deltaTotal } = awardWrites({
        uid,
        dateKey: date,
        events: [{ eventId, type: 'challenge', section: null, xp: WEEKLY_CHALLENGE_XP }],
        userSnap,
        dailySnap,
        ledgerSnaps: [ledgerSnap],
        profileSnap,
      });
      return { writes, result: { status: 200, body: { awarded: deltaTotal, value: evaluation.value } } };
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
      // Leaving the leaderboard also removes the user from any friend group
      // and challenge: group scores are only for opted-in members.
      const groups = await client.runQuery('groups', {
        filters: [{ field: 'memberUids', op: 'array-contains', value: uid }],
        limit: 20,
      });
      for (const groupDoc of groups) {
        const group = groupDoc.data || {};
        const groupId = groupDoc.path.split('/').pop();
        const remaining = (Array.isArray(group.memberUids) ? group.memberUids : [])
          .filter((entry) => entry !== uid);
        const groupChallenges = await client.runQuery('challenges', {
          filters: [{ field: 'groupId', op: '==', value: groupId }],
          limit: 100,
        });
        if (!remaining.length) {
          writes.push(
            { op: 'delete', path: groupDoc.path, precondition: { updateTime: groupDoc.updateTime } },
            ...(group.code
              ? [{ op: 'delete', path: `groupCodes/${group.code}`, precondition: { exists: true } }]
              : []),
            ...groupChallenges.map((entry) => ({
              op: 'delete', path: entry.path, precondition: { updateTime: entry.updateTime },
            })),
          );
          continue;
        }
        writes.push({
          op: 'update', path: groupDoc.path,
          precondition: { updateTime: groupDoc.updateTime },
          mask: ['memberUids', 'members', 'ownerUid', 'updatedAt'],
          fields: {
            memberUids: remaining,
            members: (Array.isArray(group.members) ? group.members : [])
              .filter((entry) => entry?.uid !== uid),
            ownerUid: group.ownerUid === uid ? remaining[0] : group.ownerUid,
            updatedAt: SERVER_TIMESTAMP,
          },
        });
        for (const entry of groupChallenges) {
          const data = entry.data || {};
          writes.push({
            op: 'update', path: entry.path,
            precondition: { updateTime: entry.updateTime },
            mask: ['memberUids', 'rows'],
            fields: {
              memberUids: (Array.isArray(data.memberUids) ? data.memberUids : []).filter((m) => m !== uid),
              rows: (Array.isArray(data.rows) ? data.rows : []).filter((row) => row?.uid !== uid),
            },
          });
        }
      }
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

  // --- Friend groups + consistency challenges (1.6.0) ---------------------
  // One group per user keeps the UI simple and the read rules provable. Every
  // mutation is server-side; the client can only read groups/challenges whose
  // memberUids contain its uid (see firestore.rules).
  const GROUP_LIMIT = 20;
  const GROUP_ID_RE = /^[A-Za-z0-9-]{10,64}$/;
  const CHALLENGE_TYPES = new Set(['workouts', 'active_days', 'steps']);
  const CHALLENGE_DURATIONS = new Set([7, 14, 30]);
  const CHALLENGE_UNITS = { workouts: 'workouts', active_days: 'active days', steps: 'steps' };

  function generateGroupCode() {
    let code = '';
    for (let i = 0; i < 8; i += 1) {
      code += FRIEND_CODE_ALPHABET[Math.floor(Math.random() * FRIEND_CODE_ALPHABET.length)];
    }
    return code;
  }

  function cleanGroupName(raw) {
    const name = String(raw || '').replace(/\s+/g, ' ').trim();
    return name.length >= 3 && name.length <= 40 ? name : null;
  }

  function cleanChallengeTitle(raw, type, target) {
    const title = String(raw || '').replace(/\s+/g, ' ').trim();
    if (title.length >= 3 && title.length <= 50) return title;
    return `${target.toLocaleString('en-US')} ${CHALLENGE_UNITS[type] || 'points'}`;
  }

  function memberSummary(uid, profile) {
    return {
      uid,
      handle: profile?.handle || 'user',
      avatarUrl: profile?.avatarUrl || null,
    };
  }

  async function memberSnapshots(uids) {
    return Promise.all(uids.map(async (memberUid) => {
      const snap = await client.getDoc(`profiles/${memberUid}`);
      return memberSummary(memberUid, snap.exists ? snap.data : null);
    }));
  }

  async function groupMembershipsFor(uid) {
    return client.runQuery('groups', {
      filters: [{ field: 'memberUids', op: 'array-contains', value: uid }],
      limit: 1,
    });
  }

  function completedWorkoutDoc(log) {
    const duration = Number(log?.duration_seconds ?? log?.duration ?? log?.elapsed ?? 0);
    if (!Number.isFinite(duration)) return false;
    // Same 10s floor for runs as for strength (mirrors client counting).
    return duration >= 10;
  }

  function healthSyncedSteps(log) {
    // Mirror the XP engine: honor both the current per-field source and the
    // legacy top-level steps_source on older health logs.
    const source = log?.sources?.steps ?? log?.steps_source;
    if (source !== 'health_connect') return 0;
    return Math.floor(finitePositive(log?.steps));
  }

  function workoutDayKey(log) {
    const raw = log?.completedAt;
    const ms = raw ? new Date(raw).getTime() : NaN;
    return Number.isFinite(ms) ? dateKeyFromMs(ms) : null;
  }

  async function requireMemberGroup(uid, groupId, options = {}) {
    if (!GROUP_ID_RE.test(String(groupId || ''))) {
      return { error: { status: 400, body: { error: 'groupId is required', code: 'invalid-argument' } } };
    }
    const snap = await client.getDoc(`groups/${groupId}`);
    if (!snap.exists) {
      return { error: { status: 404, body: { error: 'Group not found', code: 'not-found' } } };
    }
    const group = snap.data || {};
    const members = Array.isArray(group.memberUids) ? group.memberUids : [];
    if (!members.includes(uid)) {
      return { error: { status: 403, body: { error: 'You are not in this group.', code: 'permission-denied' } } };
    }
    if (options.ownerOnly && group.ownerUid !== uid) {
      return { error: { status: 403, body: { error: 'Only the group owner can do that.', code: 'permission-denied' } } };
    }
    return { snap, group, members };
  }

  async function createGroup(uid, body) {
    if (!(await socialEnabledFor(uid))) {
      return { status: 403, body: { error: 'Leaderboards are not open yet.', code: 'failed-precondition' } };
    }
    if (!(await getActiveProfile(uid))) {
      return { status: 403, body: { error: 'Join the leaderboard first.', code: 'not_joined' } };
    }
    const name = cleanGroupName(body?.name);
    if (!name) {
      return { status: 400, body: { error: 'Group names are 3-40 characters.', code: 'invalid-argument' } };
    }
    if ((await groupMembershipsFor(uid)).length) {
      return { status: 409, body: { error: 'Leave your current group first.', code: 'already_in_group' } };
    }
    const members = await memberSnapshots([uid]);
    const groupId = crypto.randomUUID();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const code = generateGroupCode();
      if ((await client.getDoc(`groupCodes/${code}`)).exists) continue;
      try {
        await client.commit([
          {
            op: 'create', path: `groups/${groupId}`, precondition: { exists: false },
            fields: {
              name,
              ownerUid: uid,
              code,
              memberUids: [uid],
              members,
              createdAt: SERVER_TIMESTAMP,
              updatedAt: SERVER_TIMESTAMP,
            },
          },
          {
            op: 'create', path: `groupCodes/${code}`, precondition: { exists: false },
            fields: { groupId, createdAt: SERVER_TIMESTAMP },
          },
        ]);
        return { status: 201, body: { ok: true, groupId, code } };
      } catch (error) {
        // A racing create for the same code (or an id collision) retries with
        // a fresh code instead of failing the user's tap.
        if (!isPreconditionFailure(error)) throw error;
      }
    }
    return { status: 503, body: { error: 'Could not reserve a group code. Try again.', code: 'unavailable' } };
  }

  async function joinGroup(uid, body) {
    if (!(await socialEnabledFor(uid))) {
      return { status: 403, body: { error: 'Leaderboards are not open yet.', code: 'failed-precondition' } };
    }
    if (!(await getActiveProfile(uid))) {
      return { status: 403, body: { error: 'Join the leaderboard first.', code: 'not_joined' } };
    }
    const code = String(body?.code || '').trim().toUpperCase();
    if (!FRIEND_CODE_RE.test(code)) {
      return { status: 400, body: { error: 'Group codes are 8 letters or numbers.', code: 'invalid-argument' } };
    }
    const codeSnap = await client.getDoc(`groupCodes/${code}`);
    if (!codeSnap.exists) {
      return { status: 404, body: { error: 'No group with that code.', code: 'not-found' } };
    }
    const groupId = codeSnap.data?.groupId;
    return commitWithRetry(async () => {
      const [groupSnap, memberships] = await Promise.all([
        client.getDoc(`groups/${groupId}`),
        groupMembershipsFor(uid),
      ]);
      if (!groupSnap.exists) {
        return { result: { status: 404, body: { error: 'Group not found', code: 'not-found' } } };
      }
      const group = groupSnap.data || {};
      const members = Array.isArray(group.memberUids) ? group.memberUids : [];
      if (members.includes(uid)) {
        return { result: { status: 200, body: { ok: true, groupId, alreadyMember: true } } };
      }
      if (memberships.some((membership) => membership.path !== `groups/${groupId}`)) {
        return { result: { status: 409, body: { error: 'Leave your current group first.', code: 'already_in_group' } } };
      }
      if (members.length >= GROUP_LIMIT) {
        return { result: { status: 409, body: { error: 'That group is full (20 members).', code: 'group_full' } } };
      }
      const mySummary = await memberSnapshots([uid]);
      const nextMembers = [
        ...(Array.isArray(group.members) ? group.members : []),
        ...mySummary,
      ];
      // Late joiners enter running challenges too: without this they are
      // absent from the challenge snapshot and (per the rules) cannot even
      // read challenges that started before they joined.
      const challengeDocs = await client.runQuery('challenges', {
        filters: [{ field: 'groupId', op: '==', value: groupId }],
        limit: 100,
      });
      const challengeWrites = challengeDocs
        .filter((doc) => doc.data?.status === 'active')
        .filter((doc) => !(Array.isArray(doc.data?.memberUids) ? doc.data.memberUids : []).includes(uid))
        .map((doc) => ({
          op: 'update', path: doc.path, precondition: { updateTime: doc.updateTime },
          mask: ['memberUids', 'rows'],
          fields: {
            memberUids: [...(Array.isArray(doc.data?.memberUids) ? doc.data.memberUids : []), uid],
            rows: [...(Array.isArray(doc.data?.rows) ? doc.data.rows : []), { ...mySummary[0], value: 0 }],
          },
        }));
      return {
        writes: [{
          op: 'update', path: `groups/${groupId}`,
          precondition: { updateTime: groupSnap.updateTime },
          mask: ['memberUids', 'members', 'updatedAt'],
          fields: {
            memberUids: [...members, uid],
            members: nextMembers,
            updatedAt: SERVER_TIMESTAMP,
          },
        }, ...challengeWrites],
        result: { status: 200, body: { ok: true, groupId } },
      };
    });
  }

  function removeMemberWrites(groupId, groupSnap, group, memberUid, { transferOwner }) {
    const members = Array.isArray(group.memberUids) ? group.memberUids : [];
    if (!members.includes(memberUid)) return null;
    const remaining = members.filter((entry) => entry !== memberUid);
    const writes = [{
      op: 'update', path: `groups/${groupId}`,
      precondition: { updateTime: groupSnap.updateTime },
      mask: ['memberUids', 'members', 'ownerUid', 'updatedAt'],
      fields: {
        memberUids: remaining,
        members: (Array.isArray(group.members) ? group.members : [])
          .filter((entry) => entry?.uid !== memberUid),
        ownerUid: transferOwner && group.ownerUid === memberUid
          ? remaining[0]
          : (group.ownerUid || remaining[0]),
        updatedAt: SERVER_TIMESTAMP,
      },
    }];
    return { remaining, writes };
  }

  async function leaveGroup(uid, body) {
    const groupId = String(body?.groupId || '');
    return commitWithRetry(async () => {
      const found = await requireMemberGroup(uid, groupId);
      if (found.error) return { result: found.error };
      const { snap, group, members } = found;
      if (members.length <= 1) {
        const challengeDocs = await client.runQuery('challenges', {
          filters: [{ field: 'groupId', op: '==', value: groupId }],
          limit: 100,
        });
        return {
          writes: [
            { op: 'delete', path: `groups/${groupId}`, precondition: { updateTime: snap.updateTime } },
            ...(group.code
              ? [{ op: 'delete', path: `groupCodes/${group.code}`, precondition: { exists: true } }]
              : []),
            ...challengeDocs.map((doc) => ({
              op: 'delete', path: doc.path, precondition: { updateTime: doc.updateTime },
            })),
          ],
          result: { status: 200, body: { ok: true, deleted: true } },
        };
      }
      const removal = removeMemberWrites(groupId, snap, group, uid, { transferOwner: true });
      const challengeDocs = await client.runQuery('challenges', {
        filters: [{ field: 'groupId', op: '==', value: groupId }],
        limit: 100,
      });
      for (const doc of challengeDocs) {
        const data = doc.data || {};
        removal.writes.push({
          op: 'update', path: doc.path, precondition: { updateTime: doc.updateTime },
          mask: ['memberUids', 'rows'],
          fields: {
            memberUids: (Array.isArray(data.memberUids) ? data.memberUids : []).filter((entry) => entry !== uid),
            rows: (Array.isArray(data.rows) ? data.rows : []).filter((row) => row?.uid !== uid),
          },
        });
      }
      return { writes: removal.writes, result: { status: 200, body: { ok: true } } };
    });
  }

  async function removeGroupMember(uid, body) {
    const groupId = String(body?.groupId || '');
    const targetUid = String(body?.memberUid || '');
    if (!targetUid || targetUid === uid) {
      return { status: 400, body: { error: 'Choose another member.', code: 'invalid-argument' } };
    }
    return commitWithRetry(async () => {
      const found = await requireMemberGroup(uid, groupId, { ownerOnly: true });
      if (found.error) return { result: found.error };
      const { snap, group } = found;
      const removal = removeMemberWrites(groupId, snap, group, targetUid, { transferOwner: false });
      if (!removal) return { result: { status: 404, body: { error: 'That member is not in the group.', code: 'not-found' } } };
      if (!removal.remaining.length) {
        return { result: { status: 400, body: { error: 'Use Leave group to delete your last group.', code: 'invalid-argument' } } };
      }
      const challengeDocs = await client.runQuery('challenges', {
        filters: [{ field: 'groupId', op: '==', value: groupId }],
        limit: 100,
      });
      for (const doc of challengeDocs) {
        const data = doc.data || {};
        removal.writes.push({
          op: 'update', path: doc.path, precondition: { updateTime: doc.updateTime },
          mask: ['memberUids', 'rows'],
          fields: {
            memberUids: (Array.isArray(data.memberUids) ? data.memberUids : []).filter((entry) => entry !== targetUid),
            rows: (Array.isArray(data.rows) ? data.rows : []).filter((row) => row?.uid !== targetUid),
          },
        });
      }
      return { writes: removal.writes, result: { status: 200, body: { ok: true } } };
    });
  }

  async function deleteGroup(uid, body) {
    const groupId = String(body?.groupId || '');
    return commitWithRetry(async () => {
      const found = await requireMemberGroup(uid, groupId, { ownerOnly: true });
      if (found.error) return { result: found.error };
      const { snap, group } = found;
      const challengeDocs = await client.runQuery('challenges', {
        filters: [{ field: 'groupId', op: '==', value: groupId }],
        limit: 100,
      });
      return {
        writes: [
          { op: 'delete', path: `groups/${groupId}`, precondition: { updateTime: snap.updateTime } },
          ...(group.code
            ? [{ op: 'delete', path: `groupCodes/${group.code}`, precondition: { exists: true } }]
            : []),
          ...challengeDocs.map((doc) => ({
            op: 'delete', path: doc.path, precondition: { updateTime: doc.updateTime },
          })),
        ],
        result: { status: 200, body: { ok: true, deleted: true } },
      };
    });
  }

  async function createChallenge(uid, body) {
    if (!(await socialEnabledFor(uid))) {
      return { status: 403, body: { error: 'Leaderboards are not open yet.', code: 'failed-precondition' } };
    }
    const groupId = String(body?.groupId || '');
    const type = String(body?.type || '');
    if (!CHALLENGE_TYPES.has(type)) {
      return { status: 400, body: { error: 'Choose a challenge type.', code: 'invalid-argument' } };
    }
    const target = Math.floor(Number(body?.target));
    if (!Number.isFinite(target) || target < 1 || target > 1_000_000) {
      return { status: 400, body: { error: 'Set a target between 1 and 1,000,000.', code: 'invalid-argument' } };
    }
    const durationDays = Math.floor(Number(body?.durationDays));
    if (!CHALLENGE_DURATIONS.has(durationDays)) {
      return { status: 400, body: { error: 'Challenges run for 7, 14 or 30 days.', code: 'invalid-argument' } };
    }
    const title = cleanChallengeTitle(body?.title, type, target);
    return commitWithRetry(async () => {
      const found = await requireMemberGroup(uid, groupId);
      if (found.error) return { result: found.error };
      const existing = await client.runQuery('challenges', {
        filters: [{ field: 'groupId', op: '==', value: groupId }],
        limit: 20,
      });
      const activeCount = existing.filter((entry) => entry.data?.status === 'active').length;
      if (activeCount >= 5) {
        return { result: { status: 409, body: { error: 'This group already has 5 active challenges.', code: 'too_many_challenges' } } };
      }
      const profiles = await memberSnapshots(found.members);
      const startsOn = dateKeyFromMs(Date.now());
      const endsOn = dateKeyFromMs(Date.now() + (durationDays - 1) * 86_400_000);
      const challengeId = crypto.randomUUID();
      return {
        writes: [{
          op: 'create', path: `challenges/${challengeId}`, precondition: { exists: false },
          fields: {
            groupId,
            title,
            type,
            target,
            durationDays,
            startsOn,
            endsOn,
            status: 'active',
            memberUids: found.members,
            rows: profiles.map((profile) => ({ ...profile, value: 0 })),
            createdBy: uid,
            createdAt: SERVER_TIMESTAMP,
            updatedAt: SERVER_TIMESTAMP,
          },
        }],
        result: { status: 201, body: { ok: true, challengeId } },
      };
    });
  }

  async function challengeRows(challenge) {
    const memberUids = Array.isArray(challenge.memberUids) ? challenge.memberUids : [];
    const startMs = Date.parse(`${challenge.startsOn}T00:00:00Z`);
    const endMs = Date.parse(`${challenge.endsOn}T00:00:00Z`) + 86_400_000;
    const rows = [];
    for (const memberUid of memberUids) {
      let value = 0;
      const workoutQuery = () => client.runQuery('workouts', {
        parentPath: `users/${memberUid}`,
        filters: [
          { field: 'completedAt', op: '>=', value: new Date(startMs) },
          { field: 'completedAt', op: '<', value: new Date(endMs) },
        ],
        limit: 500,
      });
      if (challenge.type === 'workouts') {
        const logs = await workoutQuery();
        value = logs.filter((doc) => completedWorkoutDoc(doc.data)).length;
      } else {
        const healthDocs = await client.runQuery('healthLogs', {
          parentPath: `users/${memberUid}`,
          filters: [
            { field: 'date', op: '>=', value: challenge.startsOn },
            { field: 'date', op: '<=', value: challenge.endsOn },
          ],
          limit: 62,
        });
        if (challenge.type === 'steps') {
          value = healthDocs.reduce((sum, doc) => sum + healthSyncedSteps(doc.data), 0);
        } else {
          const days = new Set();
          for (const doc of healthDocs) {
            if (healthSyncedSteps(doc.data) >= 5000) days.add(doc.data?.date);
          }
          for (const doc of await workoutQuery()) {
            if (!completedWorkoutDoc(doc.data)) continue;
            const key = workoutDayKey(doc.data);
            if (key && key >= challenge.startsOn && key <= challenge.endsOn) days.add(key);
          }
          value = days.size;
        }
      }
      rows.push({ uid: memberUid, value });
    }
    return rows;
  }

  // A consistency challenge pays each member once when their own verified
  // row reaches the target. The Worker computes the row itself and writes the
  // ledger entry in the same commit as the challenge refresh.
  async function consistencyChallengeAwardWrites(uid, challengeId, value, target, tzOffsetMinutes) {
    const numericTarget = Number(target);
    const numericValue = Number(value) || 0;
    if (!Number.isFinite(numericTarget) || numericTarget <= 0 || numericValue < numericTarget) {
      return { writes: [], awarded: 0 };
    }
    const eventId = groupChallengeEventId(challengeId);
    const offset = normalizeTzOffsetMinutes(tzOffsetMinutes);
    const dateKey = dateKeyFromMs(now() + offset * 60000);
    const [userSnap, dailySnap, ledgerSnap, profileSnap] = await Promise.all([
      client.getDoc(`users/${uid}`),
      client.getDoc(`users/${uid}/xpDaily/${dateKey}`),
      client.getDoc(`users/${uid}/xpEvents/${eventId}`),
      client.getDoc(`profiles/${uid}`),
    ]);
    if (ledgerSnap.exists) return { writes: [], awarded: 0 };
    if (!(await socialEnabledFor(uid))) return { writes: [], awarded: 0 };
    if (!activeAccount(profileSnap, userSnap) || userSnap.data?.leaderboard_opt_in === false) {
      return { writes: [], awarded: 0 };
    }
    const { writes, deltaTotal } = awardWrites({
      uid,
      dateKey,
      events: [{ eventId, type: 'consistency_challenge', section: null, xp: GROUP_CHALLENGE_XP }],
      userSnap,
      dailySnap,
      ledgerSnaps: [ledgerSnap],
      profileSnap,
    });
    return { writes, awarded: deltaTotal };
  }

  async function syncChallenge(uid, body) {
    const challengeId = String(body?.challengeId || '');
    if (!GROUP_ID_RE.test(challengeId)) {
      return { status: 400, body: { error: 'challengeId is required', code: 'invalid-argument' } };
    }
    const tzOffsetMinutes = normalizeTzOffsetMinutes(body?.tzOffsetMinutes);
    return commitWithRetry(async () => {
      const snap = await client.getDoc(`challenges/${challengeId}`);
      if (!snap.exists) {
        return { result: { status: 404, body: { error: 'Challenge not found', code: 'not-found' } } };
      }
      const challenge = snap.data || {};
      const members = Array.isArray(challenge.memberUids) ? challenge.memberUids : [];
      if (!members.includes(uid)) {
        return { result: { status: 403, body: { error: 'You are not in this group.', code: 'permission-denied' } } };
      }
      const today = dateKeyFromMs(now());
      const status = challenge.status === 'ended' || today > challenge.endsOn ? 'ended' : 'active';
      // Recompute even for an already-ended challenge so a member can still
      // claim XP for a log that landed before the end date after another
      // member's refresh marked the challenge ended.
      const computed = await challengeRows(challenge);
      const previous = new Map(
        (Array.isArray(challenge.rows) ? challenge.rows : []).map((row) => [row.uid, row]),
      );
      const profiles = await Promise.all(computed.map(async ({ uid: memberUid, value }) => {
        // Always read the current profile so handle/avatar changes show up
        // on the next refresh instead of freezing at challenge creation.
        const prior = previous.get(memberUid) || {};
        const profileSnap = await client.getDoc(`profiles/${memberUid}`);
        const profile = profileSnap.exists ? profileSnap.data : null;
        return {
          uid: memberUid,
          handle: profile?.handle || prior.handle || 'user',
          avatarUrl: profile?.avatarUrl ?? prior.avatarUrl ?? null,
          value,
        };
      }));
      profiles.sort((a, b) => (b.value - a.value) || String(a.handle).localeCompare(String(b.handle)));
      const mine = profiles.find((row) => row.uid === uid);
      const award = await consistencyChallengeAwardWrites(
        uid, challengeId, mine?.value, challenge.target, tzOffsetMinutes,
      );
      return {
        writes: [
          {
            op: 'update', path: `challenges/${challengeId}`,
            precondition: { updateTime: snap.updateTime },
            mask: ['rows', 'status', 'updatedAt'],
            fields: { rows: profiles, status, updatedAt: SERVER_TIMESTAMP },
          },
          ...award.writes,
        ],
        result: { status: 200, body: { ok: true, status, rows: profiles, awarded: award.awarded } },
      };
    });
  }

  async function deleteChallenge(uid, body) {
    const challengeId = String(body?.challengeId || '');
    if (!GROUP_ID_RE.test(challengeId)) {
      return { status: 400, body: { error: 'challengeId is required', code: 'invalid-argument' } };
    }
    return commitWithRetry(async () => {
      const snap = await client.getDoc(`challenges/${challengeId}`);
      if (!snap.exists) return { result: { status: 404, body: { error: 'Challenge not found', code: 'not-found' } } };
      const challenge = snap.data || {};
      // Membership first: a creator removed from the group (and stripped
      // from memberUids) must not keep control over its challenges.
      if (!(Array.isArray(challenge.memberUids) ? challenge.memberUids : []).includes(uid)) {
        return { result: { status: 403, body: { error: 'You are not in this group.', code: 'permission-denied' } } };
      }
      const groupSnap = await client.getDoc(`groups/${challenge.groupId}`);
      const group = groupSnap.exists ? (groupSnap.data || {}) : {};
      const canDelete = challenge.createdBy === uid || group.ownerUid === uid;
      if (!canDelete) {
        return { result: { status: 403, body: { error: 'Only the creator or group owner can delete this.', code: 'permission-denied' } } };
      }
      return {
        writes: [{ op: 'delete', path: `challenges/${challengeId}`, precondition: { updateTime: snap.updateTime } }],
        result: { status: 200, body: { ok: true } },
      };
    });
  }

  async function handleSocial(pathname, body, uid) {
    try {
      if (pathname.endsWith('/award-after-write')) {
        return body?.kind === 'health' ? await awardHealth(uid, body) : await awardWorkout(uid, body);
      }
      if (pathname.endsWith('/award-habits')) return await awardHabits(uid, body);
      if (pathname.endsWith('/award-weekly-challenge')) return await awardWeeklyChallenge(uid, body);
      if (pathname.endsWith('/join')) return await joinLeaderboard(uid, body);
      if (pathname.endsWith('/change-handle')) return await changeHandle(uid, body);
      if (pathname.endsWith('/leave')) return await leaveLeaderboard(uid);
      if (pathname.endsWith('/resolve-friend')) return await resolveFriend(uid, body);
      if (pathname.endsWith('/friend-request')) return await sendFriendRequest(uid, body);
      if (pathname.endsWith('/group-create')) return await createGroup(uid, body);
      if (pathname.endsWith('/group-join')) return await joinGroup(uid, body);
      if (pathname.endsWith('/group-leave')) return await leaveGroup(uid, body);
      if (pathname.endsWith('/group-remove-member')) return await removeGroupMember(uid, body);
      if (pathname.endsWith('/group-delete')) return await deleteGroup(uid, body);
      if (pathname.endsWith('/challenge-create')) return await createChallenge(uid, body);
      if (pathname.endsWith('/challenge-sync')) return await syncChallenge(uid, body);
      if (pathname.endsWith('/challenge-delete')) return await deleteChallenge(uid, body);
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
        // Friend groups + challenges are server-owned, so account deletion
        // cannot remove them from the client. Drop the deleted uid here and
        // hand ownership on (or delete an empty group) so no orphan group
        // keeps a removed account's handle visible.
        const groups = await client.runQuery('groups', {
          filters: [{ field: 'memberUids', op: 'array-contains', value: uid }],
          limit: 20,
        });
        for (const groupDoc of groups) {
          const group = groupDoc.data || {};
          const groupId = groupDoc.path.split('/').pop();
          const remaining = (Array.isArray(group.memberUids) ? group.memberUids : [])
            .filter((entry) => entry !== uid);
          if (!remaining.length) {
            const groupChallenges = await client.runQuery('challenges', {
              filters: [{ field: 'groupId', op: '==', value: groupId }],
              limit: 100,
            });
            await client.commit([
              { op: 'delete', path: groupDoc.path, precondition: { updateTime: groupDoc.updateTime } },
              ...(group.code
                ? [{ op: 'delete', path: `groupCodes/${group.code}`, precondition: { exists: true } }]
                : []),
              ...groupChallenges.map((entry) => ({
                op: 'delete', path: entry.path, precondition: { updateTime: entry.updateTime },
              })),
            ]);
            continue;
          }
          await client.commit([{
            op: 'update', path: groupDoc.path,
            precondition: { updateTime: groupDoc.updateTime },
            mask: ['memberUids', 'members', 'ownerUid', 'updatedAt'],
            fields: {
              memberUids: remaining,
              members: (Array.isArray(group.members) ? group.members : [])
                .filter((entry) => entry?.uid !== uid),
              ownerUid: group.ownerUid === uid ? remaining[0] : group.ownerUid,
              updatedAt: SERVER_TIMESTAMP,
            },
          }]);
        }
        const memberChallenges = await client.runQuery('challenges', {
          filters: [{ field: 'memberUids', op: 'array-contains', value: uid }],
          limit: 100,
        });
        for (const entry of memberChallenges) {
          const data = entry.data || {};
          await client.commit([{
            op: 'update', path: entry.path,
            precondition: { updateTime: entry.updateTime },
            mask: ['memberUids', 'rows'],
            fields: {
              memberUids: (Array.isArray(data.memberUids) ? data.memberUids : []).filter((m) => m !== uid),
              rows: (Array.isArray(data.rows) ? data.rows : []).filter((row) => row?.uid !== uid),
            },
          }]);
        }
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

    // Release Play purchase-token bindings whose Firebase uid no longer exists
    // (for example when account deletion's pre-delete unbind call failed offline).
    let tokenStartAfter = null;
    for (;;) {
      const tokens = await client.runQuery('billingTokens', {
        orderByName: true,
        limit: 500,
        startAfterName: tokenStartAfter,
      });
      if (!tokens.length) break;
      for (const tokenDoc of tokens) {
        const tokenUid = tokenDoc.data?.uid;
        if (tokenUid) {
          const userSnap = await client.getDoc(`users/${tokenUid}`);
          if (userSnap.exists) continue;
        }
        await client.commit([{
          op: 'delete',
          path: tokenDoc.path,
          ...(tokenDoc.updateTime ? { precondition: { updateTime: tokenDoc.updateTime } } : {}),
        }]);
      }
      tokenStartAfter = tokens[tokens.length - 1].name;
      if (tokens.length < 500) break;
    }
  }

  return { handleSocial, weeklyRollover, orphanSweep };
}
