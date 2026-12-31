import { accountStorage } from './accountStorage.js'
import { auth } from './firebase';
import { celebrateMilestone } from './celebrations.js';
import { localTzOffsetMinutes } from './tzOffset.js';

// Client for the Worker social endpoints (Option B runtime, see
// docs/IMPLEMENTATION_PLAN_SOCIAL_FOCUS.md). Same Worker origin as the AI
// proxy; every call carries the Firebase ID token. Award calls are
// fire-and-forget from write paths: the server re-reads the log document
// and computes XP itself, so the client never supplies amounts. Failed
// award calls are retried from a small local queue (server ledger ids make
// replays safe); permanent answers like "disabled" or "not_joined" are
// dropped instead of retried forever.
const WORKER_BASE = (import.meta.env.VITE_AI_PROXY_URL || '').replace(/\/$/, '');
const PENDING_KEY = 'xfit_pending_social_awards_v1';
const MAX_PENDING = 200;

export function isSocialWorkerConfigured() {
  return WORKER_BASE.length > 0;
}

// The habits/challenge awards also carry `tzOffsetMinutes` (see tzOffset.js):
// a day-boundary hint only. Every amount and every eligibility decision stays
// server-side.

export async function postSocial(path, data = {}) {
  const user = auth.currentUser;
  if (!user || !WORKER_BASE) return { ok: false, reason: 'unconfigured' };
  // Local-day hint for the date-derived awards; other endpoints ignore it.
  const payload = data?.kind === 'habits' || data?.kind === 'challenge'
    ? { ...data, tzOffsetMinutes: data.tzOffsetMinutes ?? localTzOffsetMinutes() }
    : data;
  try {
    const token = await user.getIdToken();
    const res = await fetch(`${WORKER_BASE}/social/${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, status: res.status, error: body.error || `Request failed (${res.status})`, code: body.code };
    }
    return { ok: true, ...body };
  } catch {
    return { ok: false, reason: 'network' };
  }
}

function pendingId(payload) {
  if (payload?.kind === 'health') return `health:${payload.date}`;
  if (payload?.kind === 'habits') return `habits:${payload.date}`;
  if (payload?.kind === 'challenge') return `challenge:${payload.date}:${payload.challengeId}`;
  return `workout:${payload.logId}`;
}

// Each award kind has its own endpoint; every one re-reads Firestore and
// decides the amount server-side.
function endpointFor(payload) {
  if (payload?.kind === 'habits') return 'award-habits';
  if (payload?.kind === 'challenge') return 'award-weekly-challenge';
  return 'award-after-write';
}

function readPending(uid) {
  try {
    const parsed = JSON.parse(accountStorage(uid).getItem(PENDING_KEY) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writePending(uid, items) {
  const store = accountStorage(uid);
  if (items.length) store.setItem(PENDING_KEY, JSON.stringify(items));
  else store.removeItem(PENDING_KEY);
}

function enqueue(uid, payload) {
  const id = pendingId(payload);
  if (!id || id.endsWith('undefined') || id.endsWith('null')) return;
  const items = readPending(uid);
  const index = items.findIndex(item => pendingId(item) === id);
  if (index >= 0) items[index] = payload;
  else items.push(payload);
  writePending(uid, items.slice(-MAX_PENDING));
  const inFlight = sending.get(uid);
  if (inFlight?.id === id) inFlight.updated = true;
}

function drop(uid, id) {
  writePending(uid, readPending(uid).filter((item) => pendingId(item) !== id));
}

const flushing = new Map();
const sending = new Map();

/** Retry queued awards. Safe to call often; concurrent calls share one drain. */
export function flushPendingAwards() {
  const uid = auth.currentUser?.uid;
  if (!uid) return Promise.resolve({ ok: false, reason: 'signed-out' });
  if (flushing.has(uid)) return flushing.get(uid);
  const task = (async () => {
    let last = { ok: true };
    // Another save can land while the first network call is in flight.
    for (let attempt = 0; attempt < MAX_PENDING && auth.currentUser?.uid === uid; attempt++) {
      const [item] = readPending(uid);
      if (!item) break;
      const request = { id: pendingId(item), updated: false };
      sending.set(uid, request);
      const result = await postSocial(endpointFor(item), item);
      sending.delete(uid);
      // A meal/check-in may have arrived after the Worker took its snapshot.
      if (request.updated && result.ok && result.reason === 'incomplete') continue;
      if (result.ok) {
        drop(uid, pendingId(item));
        if (uid && auth.currentUser?.uid === uid && result.awarded > 0 && typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('xfit-xp-earned', {
            detail: { uid, logId: item.logId, kind: item.kind || 'workout', xp: result.awarded },
          }));
          // Habits and challenges are not tied to a workout log, so they get
          // their own celebration instead of decorating a session card.
          if (item.kind === 'habits') {
            celebrateMilestone({
              title: 'Daily habits complete',
              subtitle: `+${result.awarded} XP`,
              description: 'You completed all your daily habits.',
              icon: 'Zap',
              kind: 'habits',
            });
          } else if (item.kind === 'challenge') {
            celebrateMilestone({
              title: 'Weekly challenge complete',
              subtitle: `+${result.awarded} XP`,
              description: 'Your selected challenge hit its target this week.',
              icon: 'Trophy',
              kind: 'challenge',
            });
          }
        }
        last = result;
        continue;
      }
      // Network/5xx: keep the item and stop; other answers are final.
      if (result.reason === 'network' || [408, 429].includes(result.status) || (result.status && result.status >= 500)) {
        last = result;
        break;
      }
      drop(uid, pendingId(item));
      last = result;
    }
    return { ...last, pending: readPending(uid).length };
  })().finally(() => {
    flushing.delete(uid);
  });
  flushing.set(uid, task);
  return task;
}

export function awardAfterWrite(payload, uid) {
  // Never throws and never blocks the caller (write paths).
  if (!uid || auth.currentUser?.uid !== uid) return Promise.resolve({ ok: false, reason: 'account-changed' });
  const dated = payload.kind === 'challenge' || payload.kind === 'habits';
  enqueue(uid, dated ? { ...payload, tzOffsetMinutes: localTzOffsetMinutes() } : payload);
  return flushPendingAwards().catch(() => ({ ok: false, reason: 'network' }));
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => { void flushPendingAwards(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void flushPendingAwards();
  });
}

/**
 * Daily habits bonus for one local date. Fire-and-forget: the worker re-reads
 * the workout, check-in, meal and plan documents and only awards when the ring
 * is genuinely full. Replays are safe (ledger id `habits:{date}`).
 */
export function awardDailyHabits(date, uid) {
  if (!date) return Promise.resolve({ ok: false, reason: 'no-date' });
  return awardAfterWrite({ kind: 'habits', date }, uid);
}

/**
 * Selected weekly challenge bonus. The worker derives the week from the local
 * date, checks the saved selection and counts progress itself.
 */
export function awardWeeklyChallenge(challengeId, date, uid) {
  if (!challengeId || !date) return Promise.resolve({ ok: false, reason: 'missing' });
  return awardAfterWrite({ kind: 'challenge', challengeId, date }, uid);
}

// Trigger only after a successful Firestore write. Selection is a hint to
// avoid unnecessary requests. The Worker checks it against the stored user.
export function checkProgressAwards(uid, date, source, profile) {
  if (!uid || !date || uid !== auth.currentUser?.uid) return;
  if (!profile) {
    try { profile = JSON.parse(localStorage.getItem(`xfit_ud_cache_${uid}`)); } catch { return; }
  }
  if (profile?.id !== uid || profile.leaderboard_opt_in !== true) return;
  const relevant = {
    workout: ['workouts', 'minutes', 'days', 'run'], meal: ['meals'], checkin: ['checkins'],
  }[source];
  if (!relevant) return;
  void awardDailyHabits(date, uid);
  const selection = profile.weekly_challenges;
  if (!Array.isArray(selection?.ids)) return;
  const day = new Date(date + 'T00:00:00Z');
  if (!Number.isFinite(day.getTime())) return;
  day.setUTCDate(day.getUTCDate() - day.getUTCDay());
  if (selection.week !== day.toISOString().slice(0, 10)) return;
  for (const id of relevant) {
    if (selection.ids.includes(id)) void awardWeeklyChallenge(id, date, uid);
  }
}

export function joinLeaderboardViaWorker(handle) {
  return postSocial('join', { handle });
}

export function changeHandleViaWorker(handle) {
  return postSocial('change-handle', { handle });
}

export function leaveLeaderboardViaWorker() {
  return postSocial('leave', {});
}

export function resolveFriendViaWorker(by, value) {
  return postSocial('resolve-friend', { by, value });
}

// Server-side friend request (resolve + idempotent pair create/reset).
// Returns { ok, status: 'pending'|'accepted'|'blocked'|..., created|reset|alreadyExists }.
export function requestFriendViaWorker(by, value) {
  return postSocial('friend-request', { by, value });
}
