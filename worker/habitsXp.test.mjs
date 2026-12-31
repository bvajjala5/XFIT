// Server-side tests for the two new XP awards (daily habits ring and selected
// weekly challenges). Run with the root suite: node --test worker/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSocialHandlers } from './social/handlers.js';
import { SERVER_TIMESTAMP, FirestoreRestError } from './social/firestoreRest.js';
import {
  HABITS_XP,
  WEEKLY_CHALLENGE_XP,
  habitsEligibility,
  habitsEventId,
  weekStartForDateKey,
  weekDates,
  rotatingChallengeId,
  challengeIdsForWeek,
  evaluateWeeklyChallenge,
  isValidDateKey,
  logDateKeyFromLog,
} from './social/weeklyChallenges.js';

// --- pure rules -----------------------------------------------------------

test('the week window is Sunday-start and derived from the local date key', () => {
  assert.equal(weekStartForDateKey('2026-12-30'), '2026-12-27');
  assert.equal(weekStartForDateKey('2026-12-27'), '2026-12-27');
  assert.deepEqual(weekDates('2026-12-27', '2026-12-30'), [
    '2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30',
  ]);
  assert.equal(weekStartForDateKey('nope'), null);
  assert.equal(isValidDateKey('2026-02-30'), false);
  assert.equal(isValidDateKey('2026-02-28'), true);
});

test('the rotating challenge is stable per week and part of the week set', () => {
  const first = rotatingChallengeId('2026-12-27');
  assert.equal(rotatingChallengeId('2026-12-27'), first);
  assert.ok(['days', 'minutes', 'checkins'].includes(first));
  assert.ok(challengeIdsForWeek('2026-12-27').includes(first));
  assert.deepEqual(challengeIdsForWeek('2026-12-27').slice(0, 3), ['workouts', 'meals', 'run']);
});

test('habit eligibility counts a rest day as the workout task only', () => {
  assert.deepEqual(
    habitsEligibility({ workoutLogged: true, restDay: false, checkinExists: true, mealLogged: true }),
    { eligible: true, tasks: { workout: true, checkin: true, meal: true }, missing: [] },
  );
  // Rest day: no workout needed.
  assert.equal(
    habitsEligibility({ workoutLogged: false, restDay: true, checkinExists: true, mealLogged: true }).eligible,
    true,
  );
  // No workout on a training day: not eligible, and the reason names it.
  const trainingDay = habitsEligibility({
    workoutLogged: false, restDay: false, checkinExists: true, mealLogged: true,
  });
  assert.equal(trainingDay.eligible, false);
  assert.deepEqual(trainingDay.missing, ['workout']);
  assert.deepEqual(
    habitsEligibility({ workoutLogged: true, restDay: false, checkinExists: false, mealLogged: false }).missing,
    ['checkin', 'meal'],
  );
});

test('challenge targets match the client and reject unknown ids', () => {
  assert.equal(evaluateWeeklyChallenge('workouts', { workouts: 3 }).met, true);
  assert.equal(evaluateWeeklyChallenge('workouts', { workouts: 2 }).met, false);
  assert.equal(evaluateWeeklyChallenge('run', { run: 5000 }).met, true);
  assert.equal(evaluateWeeklyChallenge('run', { run: 4999 }).met, false);
  assert.equal(evaluateWeeklyChallenge('minutes', { minutes: 45 }).met, true);
  assert.equal(evaluateWeeklyChallenge('meals', { meals: 5 }).met, true);
  assert.equal(evaluateWeeklyChallenge('checkins', { checkins: 3 }).met, true);
  assert.equal(evaluateWeeklyChallenge('days', { days: 2 }).met, true);
  assert.deepEqual(evaluateWeeklyChallenge('nope', { nope: 99 }), {
    id: 'nope', met: false, value: 0, target: 0, reason: 'unknown_challenge',
  });
});

test('a log stamped with a local date key keeps that date', () => {
  assert.equal(logDateKeyFromLog({ date: '2026-12-30' }, null), '2026-12-30');
  assert.equal(logDateKeyFromLog({}, '2026-12-30'), '2026-12-30');
  assert.equal(logDateKeyFromLog({ date: 'not-a-date' }, '2026-12-30'), '2026-12-30');
});

// --- handler flows over a fake Firestore ----------------------------------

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
        for (const key of write.mask) if (!(key in fields)) delete next[key];
        applyFields(fields);
      } else {
        for (const key of Object.keys(next)) delete next[key];
        applyFields(fields);
      }
      this.docs.set(write.path, { data: next, updateTime: String(++this.counter) });
    }
  }

  async runQuery(collectionId, { filters = [], limit = 500, startAfterName, parentPath = null } = {}) {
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
    if (startAfterName) entries = entries.filter(entry => entry.name > startAfterName);
    return entries.slice(0, limit);
  }
}

const DATE = '2026-12-30';      // Wednesday
const WEEK_START = '2026-12-27'; // Sunday

function setup(uid = 'alice') {
  const fake = new FakeFirestore();
  fake.seed('config/social', { enabled: true, allowlistUids: [] });
  fake.seed(`users/${uid}`, { xpTotal: 0, leaderboard_opt_in: true });
  fake.seed(`profiles/${uid}`, { handle: 'alice_fit', public: true });
  return { fake, handlers: createSocialHandlers(fake, { now: () => Date.parse('2026-12-31T12:00Z') }), uid };
}

test('daily habits award needs every task, then pays once', async (t) => {
  const { fake, handlers, uid } = setup();

  await t.test('incomplete day is refused and names what is missing', async () => {
    fake.seed(`users/${uid}/workouts/w1`, { date: DATE, duration_seconds: 900, type: 'strength' });
    fake.seed(`users/${uid}/checkins/${DATE}`, { savedAt: 'x' });
    const result = await handlers.handleSocial('/social/award-habits', { date: DATE }, uid);
    assert.equal(result.status, 200);
    assert.equal(result.body.awarded, 0);
    assert.equal(result.body.reason, 'incomplete');
    assert.deepEqual(result.body.missing, ['meal']);
    assert.equal(fake.docs.get(`users/${uid}`).data.xpTotal, 0);
  });

  await t.test('a full day pays the habits bonus exactly once', async () => {
    fake.seed(`users/${uid}/foodLogs/${DATE}/entries/e1`, { mealType: 'lunch', calories: 500 });
    const first = await handlers.handleSocial('/social/award-habits', { date: DATE }, uid);
    assert.equal(first.body.awarded, HABITS_XP, JSON.stringify(first.body));
    assert.equal(fake.docs.get(`users/${uid}`).data.xpTotal, HABITS_XP);
    assert.ok(fake.docs.get(`users/${uid}/xpEvents/${habitsEventId(DATE)}`));

    // A replay (retry queue, double mount) must not pay twice.
    const replay = await handlers.handleSocial('/social/award-habits', { date: DATE }, uid);
    assert.equal(replay.body.awarded, 0);
    assert.equal(replay.body.reason, 'already_awarded');
    assert.equal(fake.docs.get(`users/${uid}`).data.xpTotal, HABITS_XP);
  });

  await t.test('a rest day does not require a workout', async () => {
    const restDate = '2026-12-31'; // Thursday
    fake.seed(`users/${uid}/schedule/thursday`, { is_rest_day: true, workout_id: null });
    fake.seed(`users/${uid}/checkins/${restDate}`, { savedAt: 'x' });
    fake.seed(`users/${uid}/foodLogs/${restDate}/entries/e1`, { mealType: 'breakfast' });
    const result = await handlers.handleSocial('/social/award-habits', { date: restDate }, uid);
    assert.equal(result.body.awarded, HABITS_XP, JSON.stringify(result.body));
  });

  await t.test('a training day without a workout is refused', async () => {
    const trainingDate = '2026-12-29'; // Tuesday
    fake.seed(`users/${uid}/schedule/tuesday`, { is_rest_day: false, workout_id: 'w9' });
    fake.seed(`users/${uid}/checkins/${trainingDate}`, { savedAt: 'x' });
    fake.seed(`users/${uid}/foodLogs/${trainingDate}/entries/e1`, { mealType: 'dinner' });
    const result = await handlers.handleSocial('/social/award-habits', { date: trainingDate }, uid);
    assert.equal(result.body.awarded, 0);
    assert.deepEqual(result.body.missing, ['workout']);
  });

  await t.test('bad date and non-social accounts get nothing', async () => {
    const bad = await handlers.handleSocial('/social/award-habits', { date: '30-12-2026' }, uid);
    assert.equal(bad.status, 400);

    fake.seed('config/social', { enabled: false, allowlistUids: [] });
    const disabled = await handlers.handleSocial('/social/award-habits', { date: DATE }, uid);
    assert.equal(disabled.body.reason, 'disabled');
    fake.seed('config/social', { enabled: true, allowlistUids: [] });

    fake.seed('users/bob', { xpTotal: 0 });
    const notJoined = await handlers.handleSocial('/social/award-habits', { date: DATE }, 'bob');
    assert.equal(notJoined.body.reason, 'not_joined');
  });
});

test('the daily cap limits the habits bonus instead of exceeding it', async () => {
  const { fake, handlers, uid } = setup();
  fake.seed(`users/${uid}`, { xpTotal: 90, leaderboard_opt_in: true });
  fake.seed(`users/${uid}/xpDaily/${DATE}`, { xp: 95 });
  fake.seed(`users/${uid}/workouts/w1`, { date: DATE, duration_seconds: 900, type: 'strength' });
  fake.seed(`users/${uid}/checkins/${DATE}`, { savedAt: 'x' });
  fake.seed(`users/${uid}/foodLogs/${DATE}/entries/e1`, { mealType: 'lunch' });
  const result = await handlers.handleSocial('/social/award-habits', { date: DATE }, uid);
  assert.equal(result.body.awarded, 5, JSON.stringify(result.body));
  assert.equal(fake.docs.get(`users/${uid}/xpDaily/${DATE}`).data.xp, 100);
});

test('weekly challenge XP is validated from the saved selection and real logs', async (t) => {
  const { fake, handlers, uid } = setup();

  await t.test('an unselected challenge is refused', async () => {
    fake.seed(`users/${uid}`, {
      xpTotal: 0, leaderboard_opt_in: true,
      weekly_challenges: { week: WEEK_START, ids: ['run'] },
    });
    const result = await handlers.handleSocial(
      '/social/award-weekly-challenge', { date: DATE, challengeId: 'workouts' }, uid,
    );
    assert.equal(result.body.awarded, 0);
    assert.equal(result.body.reason, 'not_selected');
  });

  await t.test('an unknown challenge id for the week is rejected', async () => {
    const result = await handlers.handleSocial(
      '/social/award-weekly-challenge', { date: DATE, challengeId: 'marathon' }, uid,
    );
    assert.equal(result.status, 400);
  });

  await t.test('a selection saved for a different week does not pay', async () => {
    fake.seed(`users/${uid}`, {
      xpTotal: 0, leaderboard_opt_in: true,
      weekly_challenges: { week: '2026-12-20', ids: ['workouts'] },
    });
    const result = await handlers.handleSocial(
      '/social/award-weekly-challenge', { date: DATE, challengeId: 'workouts' }, uid,
    );
    assert.equal(result.body.reason, 'not_selected');
  });

  await t.test('incomplete progress pays nothing, then completion pays once', async () => {
    fake.seed(`users/${uid}`, {
      xpTotal: 0, leaderboard_opt_in: true,
      weekly_challenges: { week: WEEK_START, ids: ['workouts'] },
    });
    fake.seed(`users/${uid}/workouts/w1`, { date: '2026-12-28', duration_seconds: 600, type: 'strength' });
    fake.seed(`users/${uid}/workouts/w2`, { date: '2026-12-29', duration_seconds: 600, type: 'strength' });
    const short = await handlers.handleSocial(
      '/social/award-weekly-challenge', { date: DATE, challengeId: 'workouts' }, uid,
    );
    assert.equal(short.body.awarded, 0);
    assert.equal(short.body.value, 2);
    assert.equal(short.body.target, 3);

    fake.seed(`users/${uid}/workouts/w3`, { date: DATE, duration_seconds: 600, type: 'strength' });
    const first = await handlers.handleSocial(
      '/social/award-weekly-challenge', { date: DATE, challengeId: 'workouts' }, uid,
    );
    assert.equal(first.body.awarded, WEEKLY_CHALLENGE_XP, JSON.stringify(first.body));

    const replay = await handlers.handleSocial(
      '/social/award-weekly-challenge', { date: DATE, challengeId: 'workouts' }, uid,
    );
    assert.equal(replay.body.awarded, 0);
    assert.equal(replay.body.reason, 'already_awarded');
    assert.equal(fake.docs.get(`users/${uid}`).data.xpTotal, WEEKLY_CHALLENGE_XP);
  });

  await t.test('a workout outside the week does not count', async () => {
    // Fresh account so the earlier award in this week cannot mask the result.
    const other = setup('carol');
    other.fake.seed(`users/carol`, {
      xpTotal: 0, leaderboard_opt_in: true,
      weekly_challenges: { week: WEEK_START, ids: ['workouts'] },
    });
    // Previous week's sessions only.
    for (const [id, date] of [['p1', '2026-12-21'], ['p2', '2026-12-22'], ['p3', '2026-12-23']]) {
      other.fake.seed(`users/carol/workouts/${id}`, { date, duration_seconds: 600, type: 'strength' });
    }
    const result = await other.handlers.handleSocial(
      '/social/award-weekly-challenge', { date: DATE, challengeId: 'workouts' }, 'carol',
    );
    assert.equal(result.body.awarded, 0);
    assert.equal(result.body.reason, 'incomplete');
  });
});

test('meals count once per type per day and runs count metres', async (t) => {
  const { fake, handlers, uid } = setup();

  await t.test('five entries of one meal type on one day is not five meals', async () => {
    fake.seed(`users/${uid}`, {
      xpTotal: 0, leaderboard_opt_in: true,
      weekly_challenges: { week: WEEK_START, ids: ['meals'] },
    });
    for (let i = 0; i < 5; i += 1) {
      fake.seed(`users/${uid}/foodLogs/${DATE}/entries/e${i}`, { mealType: 'lunch' });
    }
    const result = await handlers.handleSocial(
      '/social/award-weekly-challenge', { date: DATE, challengeId: 'meals' }, uid,
    );
    assert.equal(result.body.awarded, 0);
    assert.equal(result.body.value, 1);
  });

  await t.test('distinct types across days reach the meal target', async () => {
    const days = ['2026-12-28', '2026-12-29', '2026-12-30'];
    const types = ['breakfast', 'lunch', 'dinner'];
    days.forEach((day, dayIndex) => {
      types.forEach((type, typeIndex) => {
        fake.seed(`users/${uid}/foodLogs/${day}/entries/${type}${typeIndex}`, { mealType: type });
      });
      assert.ok(dayIndex >= 0);
    });
    const result = await handlers.handleSocial(
      '/social/award-weekly-challenge', { date: DATE, challengeId: 'meals' }, uid,
    );
    assert.equal(result.body.value, 9);
    assert.equal(result.body.awarded, WEEKLY_CHALLENGE_XP, JSON.stringify(result.body));
  });

  await t.test('runs are summed in metres and a short total is refused', async () => {
    fake.seed(`users/${uid}`, {
      xpTotal: 0, leaderboard_opt_in: true,
      weekly_challenges: { week: WEEK_START, ids: ['run'] },
    });
    fake.seed(`users/${uid}/workouts/r1`, { date: '2026-12-28', type: 'run', distance: 2000, duration_seconds: 900 });
    fake.seed(`users/${uid}/workouts/r2`, { date: '2026-12-29', type: 'run', distance: 2900, duration_seconds: 900 });
    // A strength session must not add distance.
    fake.seed(`users/${uid}/workouts/s1`, { date: '2026-12-29', type: 'strength', distance: 5000, duration_seconds: 900 });
    const short = await handlers.handleSocial(
      '/social/award-weekly-challenge', { date: DATE, challengeId: 'run' }, uid,
    );
    assert.equal(short.body.awarded, 0);
    assert.equal(short.body.value, 4900);

    fake.seed(`users/${uid}/workouts/r3`, { date: DATE, type: 'run', distance: 100, duration_seconds: 600 });
    const done = await handlers.handleSocial(
      '/social/award-weekly-challenge', { date: DATE, challengeId: 'run' }, uid,
    );
    assert.equal(done.body.awarded, WEEKLY_CHALLENGE_XP, JSON.stringify(done.body));
  });

  await t.test('check-ins are counted from saved documents only', async () => {
    const rotating = rotatingChallengeId(WEEK_START);
    if (rotating !== 'checkins') {
      // The rotation is deterministic; only exercise the check-in counter when
      // this week's rotation is the check-in challenge.
      const result = await handlers.handleSocial(
        '/social/award-weekly-challenge', { date: DATE, challengeId: 'checkins' }, uid,
      );
      assert.equal(result.status, 400);
      return;
    }
    fake.seed(`users/${uid}`, {
      xpTotal: 0, leaderboard_opt_in: true,
      weekly_challenges: { week: WEEK_START, ids: ['checkins'] },
    });
    ['2026-12-28', '2026-12-29', '2026-12-30'].forEach((day) => {
      fake.seed(`users/${uid}/checkins/${day}`, { savedAt: 'x' });
    });
    const result = await handlers.handleSocial(
      '/social/award-weekly-challenge', { date: DATE, challengeId: 'checkins' }, uid,
    );
    assert.equal(result.body.awarded, WEEKLY_CHALLENGE_XP, JSON.stringify(result.body));
  });
});

test('challenge and habits awards update the public profile mirror', async () => {
  const { fake, handlers, uid } = setup();
  fake.seed(`users/${uid}/workouts/w1`, { date: DATE, duration_seconds: 900, type: 'strength' });
  fake.seed(`users/${uid}/checkins/${DATE}`, { savedAt: 'x' });
  fake.seed(`users/${uid}/foodLogs/${DATE}/entries/e1`, { mealType: 'lunch' });
  const result = await handlers.handleSocial('/social/award-habits', { date: DATE }, uid);
  assert.equal(result.body.awarded, HABITS_XP);
  const profile = fake.docs.get(`profiles/${uid}`).data;
  assert.equal(profile.xpTotal, HABITS_XP);
  assert.equal(profile.weekXp, HABITS_XP);
  assert.equal(fake.docs.get(`users/${uid}`).data.lastXpDate, DATE);
});

test('rotation matches the actual Home week counter across time zones', async () => {
  const { weekProgress } = await import('../src/lib/progress.js')
  for (let day = 1; day < 365; day += 7) {
    const { quests, dates } = weekProgress([], new Date(2026, 0, day, 12))
    assert.equal(rotatingChallengeId(dates[0]), quests.at(-1).id)
  }
})

test('Firestore queries use the nested parent path, never a parent JSON field', async () => {
  const { createFirestoreRestClient } = await import('./social/firestoreRest.js')
  const client = createFirestoreRestClient({
    env: { FIREBASE_PROJECT_ID: 'demo', FIRESTORE_API_BASE: 'http://localhost' },
    fetchImpl: async (url, init) => {
      assert.ok(url.endsWith('/documents/users/alice/foodLogs/2026-12-30:runQuery'))
      assert.deepEqual(Object.keys(JSON.parse(init.body)), ['structuredQuery'])
      return { ok: true, json: async () => [] }
    },
  })
  await client.runQuery('entries', { parentPath: 'users/alice/foodLogs/2026-12-30' })
})

test('reject future and stale dates, page past old sessions and protect newer streaks', async () => {
  const { handlers, uid, fake } = setup()
  for (const date of ['2027-01-01', '2026-12-15']) {
    assert.equal((await handlers.handleSocial('/social/award-habits', { date }, uid)).status, 400)
  }
  fake.seed(`users/${uid}`, { lastXpDate: '2026-12-31', streakDays: 4, weekKey: '2026-12-28', weekXp: 11 })
  const date = '2026-12-27'
  for (let i = 0; i < 501; i++) fake.seed(`users/${uid}/workouts/a${i}`, { date: '2025-12-01', duration_seconds: 900 })
  fake.seed(`users/${uid}/workouts/z`, { date, duration_seconds: 900 })
  fake.seed(`users/${uid}/checkins/${date}`, { date })
  fake.seed(`users/${uid}/foodLogs/${date}/entries/e1`, { mealType: 'lunch' })
  const res = await handlers.handleSocial('/social/award-habits', { date, xp: 999 }, uid)
  assert.equal(res.body.awarded, HABITS_XP)
  const user = fake.docs.get(`users/${uid}`).data
  assert.equal(user.lastXpDate, '2026-12-31')
  assert.equal(user.streakDays, 4)
  assert.equal(user.weekXp, 11)
})

test('concurrent requests share one ledger entry and a retry sees the new cap', async () => {
  const { fake, handlers, uid } = setup()
  fake.seed(`users/${uid}/workouts/w`, { date: DATE, duration_seconds: 900 })
  fake.seed(`users/${uid}/checkins/${DATE}`, { date: DATE })
  fake.seed(`users/${uid}/foodLogs/${DATE}/entries/e`, { mealType: 'lunch' })
  fake.seed(`users/${uid}/xpDaily/${DATE}`, { xp: 98 })
  const award = () => handlers.handleSocial('/social/award-habits', { date: DATE }, uid)
  const results = await Promise.all([award(), award()])
  assert.deepEqual(results.map(r => r.body.awarded).sort(), [0, 2])
  assert.equal(fake.docs.get(`users/${uid}/xpDaily/${DATE}`).data.xp, 100)
  assert.equal(fake.docs.get(`profiles/${uid}`).data.xpTotal, 2)
})

test('all rotations re-read their own data and exclude manual health entries', async () => {
  const seen = new Set()
  for (const date of ['2026-12-09', '2026-12-16', '2026-12-23']) {
    const { fake, uid } = setup()
    const handlers = createSocialHandlers(fake, { now: () => Date.parse(date + 'T12:00Z') })
    const week = weekStartForDateKey(date)
    const id = rotatingChallengeId(week)
    seen.add(id)
    fake.seed(`users/${uid}`, { leaderboard_opt_in: true, weekly_challenges: { week, ids: [id] } })
    fake.seed(`users/${uid}/healthLogs/${date}`, { steps: 12000, source: 'manual' })
    const award = () => handlers.handleSocial('/social/award-weekly-challenge', { challengeId: id, date }, uid)
    assert.equal((await award()).body.awarded, 0)
    for (const day of weekDates(week, date).slice(0, 3)) {
      if (id === 'checkins') fake.seed(`users/${uid}/checkins/${day}`, { date: day })
      else fake.seed(`users/${uid}/workouts/${day}`, { date: day, duration_seconds: 900 })
    }
    assert.equal((await award()).body.awarded, WEEKLY_CHALLENGE_XP)
    assert.equal((await award()).body.awarded, 0)
  }
  assert.equal(seen.size, 3)
})
