import { auth } from './firebase';

// Client for the Worker social endpoints (Option B runtime, see
// docs/IMPLEMENTATION_PLAN_SOCIAL_FOCUS.md). Same Worker origin as the AI
// proxy; every call carries the Firebase ID token. Award calls are
// fire-and-forget from write paths: the server re-reads the log document
// and computes XP itself, so a missed call only delays accrual until the
// next write/sync for that day (ledger ids make replays safe).
const WORKER_BASE = (import.meta.env.VITE_AI_PROXY_URL || '').replace(/\/$/, '');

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

export function awardAfterWrite(payload) {
  // Never throws and never blocks the caller (write paths).
  return postSocial('award-after-write', payload).catch(() => ({ ok: false, reason: 'network' }));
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
