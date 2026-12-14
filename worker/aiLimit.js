// Per-user daily AI allowance (free tier). One soft cap keeps a single
// account from draining the shared Gemini quota; a paid tier can raise
// AI_DAILY_LIMIT per plan later. Counts live in Firestore at
// users/{uid}/aiUsage/{yyyy-mm-dd} (UTC day) via the REST client, so the
// limit survives Worker isolate recycling. Best-effort: if Firestore is
// unreachable the request is allowed (the per-minute limiter still applies)
// rather than taking all AI down with a datastore hiccup.
import { SERVER_TIMESTAMP } from './social/firestoreRest.js';

export const AI_DAILY_LIMIT = 50;

export function aiUsageDayKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

export function aiLimitExceeded(count, limit = AI_DAILY_LIMIT) {
  return Number(count || 0) >= limit;
}

/**
 * Reads today's count and, when under the limit, increments it.
 * Returns { allowed, count, dayKey, degraded? }.
 */
export async function consumeAiQuota(client, uid, { now = new Date() } = {}) {
  const dayKey = aiUsageDayKey(now);
  const path = `users/${uid}/aiUsage/${dayKey}`;
  try {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const snap = await client.getDoc(path);
      const count = snap.exists ? Number(snap.data?.count || 0) : 0;
      if (aiLimitExceeded(count)) return { allowed: false, count, dayKey };
      try {
        await client.commit([{
          op: snap.exists ? 'update' : 'create',
          path,
          precondition: snap.exists ? { updateTime: snap.updateTime } : { exists: false },
          ...(snap.exists ? { mask: ['count', 'updatedAt'] } : {}),
          fields: { count: count + 1, updatedAt: SERVER_TIMESTAMP },
        }]);
        return { allowed: true, count: count + 1, dayKey };
      } catch (error) {
        // Lost a race with a concurrent request — re-read and retry once.
        if (attempt === 0 && /already exists|updateTime|precondition|FAILED_PRECONDITION/i.test(error?.message || '')) {
          continue;
        }
        throw error;
      }
    }
    return { allowed: true, count: null, dayKey, degraded: true };
  } catch (error) {
    console.error('AI quota check failed (allowing):', error?.message || 'unknown');
    return { allowed: true, count: null, dayKey, degraded: true };
  }
}
