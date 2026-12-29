import { accountStorage } from './accountStorage.js'
import { auth } from './firebase';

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

export async function postSocial(path, data = {}) {
  const user = auth.currentUser;
  if (!user || !WORKER_BASE) return { ok: false, reason: 'unconfigured' };
  try {
    const token = await user.getIdToken();
    const res = await fetch(`${WORKER_BASE}/social/${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(data),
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
  return payload?.kind === 'health' ? `health:${payload.date}` : `workout:${payload.logId}`;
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
  const items = readPending(uid).filter((item) => pendingId(item) !== id);
  items.push(payload);
  writePending(uid, items.slice(-MAX_PENDING));
}

function drop(uid, id) {
  writePending(uid, readPending(uid).filter((item) => pendingId(item) !== id));
}

const flushing = new Map();

/** Retry queued awards. Safe to call often; concurrent calls share one drain. */
export function flushPendingAwards() {
  const uid = auth.currentUser?.uid;
  if (!uid) return Promise.resolve({ ok: false, reason: 'signed-out' });
  if (flushing.has(uid)) return flushing.get(uid);
  const task = (async () => {
    const items = readPending(uid);
    if (!items.length) return { ok: true, pending: 0 };
    let last = { ok: true };
    for (const item of items) {
      if (auth.currentUser?.uid !== uid) break;
      const result = await postSocial('award-after-write', item);
      if (result.ok) {
        drop(uid, pendingId(item));
        if (uid && auth.currentUser?.uid === uid && result.awarded > 0 && typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('xfit-xp-earned', {
            detail: { uid, logId: item.logId, xp: result.awarded },
          }));
        }
        last = result;
        continue;
      }
      // Network/5xx: keep the item and stop; other answers are final.
      if (result.reason === 'network' || (result.status && result.status >= 500)) {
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
  enqueue(uid, payload);
  if (!uid || auth.currentUser?.uid !== uid) return Promise.resolve({ ok: false, reason: 'account-changed' });
  return flushPendingAwards().catch(() => ({ ok: false, reason: 'network' }));
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => { void flushPendingAwards(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void flushPendingAwards();
  });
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
