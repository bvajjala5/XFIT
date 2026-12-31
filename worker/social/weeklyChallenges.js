// Pure rules for the two new XP awards: the Home "daily habits" bonus and the
// selected weekly challenges. Kept free of Firebase imports so the worker can
// use them and plain Node can test them.
//
// Every rule here mirrors what the client shows, but the worker is the only
// place that decides whether an award is earned: it re-reads the workout logs,
// check-in, food log and schedule documents itself and never trusts an amount,
// a status or a "done" flag sent by the app.
export const HABITS_XP = 15;
export const WEEKLY_CHALLENGE_XP = 25;
export const GROUP_CHALLENGE_XP = 50;

// Home ring tasks: a workout (unless the plan says rest), a check-in and a meal.
export const HABIT_TASKS = Object.freeze(['workout', 'checkin', 'meal']);

// Same targets as src/lib/progress.js weekProgress().
export const WEEKLY_CHALLENGE_TARGETS = Object.freeze({
  workouts: 3,
  meals: 5,
  run: 5000,
  days: 2,
  minutes: 45,
  checkins: 3,
});

// Same floors the app counts with: src/lib/workoutLogs.js stops at 10s, and
// the XP engine's 4h ceiling stops an impossible "session" from counting.
export const MIN_WORKOUT_SECONDS = 10;
export const MAX_WORKOUT_SECONDS = 4 * 60 * 60;

// UTC+14 … UTC-12, the real range of civil offsets. A client hint outside it
// is ignored rather than allowed to shift a date arbitrarily.
const MAX_TZ_OFFSET_MINUTES = 840;

const ROTATING = ['days', 'minutes', 'checkins'];

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

function pad2(n) {
  return String(n).padStart(2, '0');
}

function parseDateKey(dateKey) {
  const text = String(dateKey || '');
  if (!DATE_KEY_RE.test(text)) return null;
  const [year, month, day] = text.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return Number.isNaN(date.getTime()) ? null : date;
}

function toDateKey(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function isValidDateKey(dateKey) {
  const date = parseDateKey(dateKey);
  return Boolean(date) && toDateKey(date) === String(dateKey);
}

/** Sunday-start week containing `dateKey` (same window the app calls a week). */
export function weekStartForDateKey(dateKey) {
  const date = parseDateKey(dateKey);
  if (!date) return null;
  date.setDate(date.getDate() - date.getDay());
  return toDateKey(date);
}

/** Date keys from the week start through `endDateKey`, inclusive. */
export function weekDates(weekStart, endDateKey) {
  const start = parseDateKey(weekStart);
  const end = parseDateKey(endDateKey);
  if (!start || !end || end < start) return [];
  const dates = [];
  const cursor = new Date(start);
  for (let i = 0; i < 7 && cursor <= end; i += 1) {
    dates.push(toDateKey(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  return dates;
}

/** The rotating challenge for a week, chosen the same way the client does. */
export function rotatingChallengeId(weekStart) {
  const start = parseDateKey(weekStart);
  if (!start) return ROTATING[0];
  // weekProgress uses local calendar days since the epoch, independent of DST.
  const hash = Math.floor(Date.parse(weekStart) / (7 * 86400000));
  return ROTATING[Math.abs(hash) % ROTATING.length];
}

/** Challenge ids a user can hold for a week (the fixed three + the rotation). */
export function challengeIdsForWeek(weekStart) {
  return ['workouts', 'meals', 'run', rotatingChallengeId(weekStart)];
}

export function isChallengeIdForWeek(id, weekStart) {
  return challengeIdsForWeek(weekStart).includes(String(id || ''));
}

/** Event id for the ledger: one award per user/week/challenge. */
export function challengeEventId(weekStart, id) {
  return `challenge:${weekStart}:${id}`;
}

export function habitsEventId(dateKey) {
  return `habits:${dateKey}`;
}

/** Event id for the ledger: one group consistency challenge award per user. */
export function groupChallengeEventId(challengeId) {
  return `group-challenge:${String(challengeId || '')}`;
}

/**
 * Whether every Home task is satisfied for `dateKey`, from server-read facts.
 * `restDay` comes from the saved weekly plan for that weekday, so a planned
 * rest day counts as the workout task instead of blocking the bonus forever.
 */
export function habitsEligibility({ workoutLogged, restDay, checkinExists, mealLogged } = {}) {
  const tasks = {
    workout: Boolean(workoutLogged) || Boolean(restDay),
    checkin: Boolean(checkinExists),
    meal: Boolean(mealLogged),
  };
  const missing = HABIT_TASKS.filter((task) => !tasks[task]);
  return { eligible: missing.length === 0, tasks, missing };
}

/**
 * Evaluate one weekly challenge from totals the worker counted itself.
 * `totals` uses the challenge ids as keys (workouts: sessions, meals: distinct
 * meal type/day pairs, run: metres, days: distinct active days, minutes:
 * whole minutes, checkins: days with a saved check-in).
 */
export function evaluateWeeklyChallenge(id, totals = {}) {
  const key = String(id || '');
  const target = WEEKLY_CHALLENGE_TARGETS[key];
  if (!target) return { id: key, met: false, value: 0, target: 0, reason: 'unknown_challenge' };
  const raw = Number(totals[key]);
  const value = Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0;
  return { id: key, met: value >= target, value, target, reason: value >= target ? 'met' : 'incomplete' };
}

/**
 * Minutes east of UTC for the person's device, as a bounded hint. Never an
 * amount or a status: it only says which local day a stored timestamp fell on,
 * the same way the app's own `localDateStr()` reads logs.
 */
export function normalizeTzOffsetMinutes(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  const rounded = Math.trunc(number);
  if (rounded < -720 || rounded > MAX_TZ_OFFSET_MINUTES) return 0;
  return rounded;
}

function coerceMs(value) {
  if (value == null) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.getTime();
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'object') {
    if (typeof value.toDate === 'function') {
      const date = value.toDate();
      return date instanceof Date && !Number.isNaN(date.getTime()) ? date.getTime() : null;
    }
    if (Number.isFinite(value.seconds)) {
      return value.seconds * 1000 + Math.floor((value.nanoseconds || 0) / 1_000_000);
    }
  }
  const parsed = new Date(value).getTime();
  return Number.isNaN(parsed) ? null : parsed;
}

function dateKeyAtOffset(ms, tzOffsetMinutes) {
  const shifted = new Date(ms + normalizeTzOffsetMinutes(tzOffsetMinutes) * 60_000);
  return `${shifted.getUTCFullYear()}-${pad2(shifted.getUTCMonth() + 1)}-${pad2(shifted.getUTCDate())}`;
}

/**
 * Local date key for a stored log. Preference order:
 *  1. `local_date` — stamped by the app on the device that logged the session;
 *  2. `date` when it already is a `yyyy-mm-dd` key;
 *  3. the stored timestamp (`completedAt`, as Firestore writes it) shifted by
 *     the caller's bounded UTC offset, so an evening session in UTC+X is not
 *     filed under the next/previous UTC day.
 */
export function logDateKeyFromLog(log = {}, fallbackDateKey = null, { tzOffsetMinutes = 0 } = {}) {
  const stampedLocal = typeof log.local_date === 'string' && isValidDateKey(log.local_date)
    ? log.local_date
    : null;
  if (stampedLocal) return stampedLocal;
  const stamped = typeof log.date === 'string' && isValidDateKey(log.date) ? log.date : null;
  if (stamped) return stamped;
  const ms = coerceMs(log.completedAt ?? log.createdAt ?? log.date ?? log.timestamp);
  if (ms == null) return fallbackDateKey;
  return dateKeyAtOffset(ms, tzOffsetMinutes);
}

/**
 * Whether a stored workout document counts as a completed session, using the
 * same rules the app applies before it adds a log to Home/Stats. Guards the
 * two award paths against aborted fragments, impossible durations and a
 * document that names a different account.
 */
export function isCountedWorkoutLog(log = {}, uid = null) {
  if (!log || typeof log !== 'object') return false;
  const owner = log.uid ?? log.user_id ?? log.userId;
  if (uid && typeof owner === 'string' && owner.length > 0 && owner !== uid) return false;
  const duration = Number(log.duration_seconds ?? log.duration ?? log.elapsed ?? 0);
  if (!Number.isFinite(duration)) return false;
  if (duration < MIN_WORKOUT_SECONDS || duration > MAX_WORKOUT_SECONDS) return false;
  return true;
}

/**
 * Normalize stored workout documents into countable sessions with their local
 * date key: valid completions only, one entry per document/id, and never a
 * session attributed to a day the worker cannot place.
 */
export function countedWorkoutLogs(entries = [], { uid = null, tzOffsetMinutes = 0 } = {}) {
  const seen = new Set();
  const logs = [];
  for (const entry of entries) {
    const data = entry?.data || {};
    if (!isCountedWorkoutLog(data, uid)) continue;
    const key = String(data.id ?? entry?.id ?? '');
    if (key) {
      if (seen.has(key)) continue;
      seen.add(key);
    }
    logs.push({
      id: key || null,
      data,
      dateKey: logDateKeyFromLog(data, null, { tzOffsetMinutes }),
    });
  }
  return logs;
}
