// Per-user daily AI allowance. Free tier is AI_DAILY_LIMIT; Uttar Pro
// (paid plan, and gifted via the Admin Control Hub) raises the daily cap
// to UTTAR_PRO_DAILY_LIMIT while the grant is active. Counts live in
// Firestore at users/{uid}/aiUsage/{yyyy-mm-dd} (UTC day) via the REST
// client, so the limit survives Worker isolate recycling. Best-effort: if
// Firestore is unreachable the request is allowed (the per-minute limiter
// still applies) rather than taking all AI down with a datastore hiccup.
import { SERVER_TIMESTAMP } from './social/firestoreRest.js';

export const AI_DAILY_LIMIT = 50;
// Uttar Pro plan limits. The admin app gifts exactly these values, and the
// entitlement check below only honours gift records carrying them exactly,
// so a forged client-side record can never mint a bigger allowance.
export const UTTAR_PRO_DAILY_LIMIT = 500;
export const UTTAR_PRO_GIFT_DAYS = 30;
// Play Billing subscription product (created in Play Console at launch).
// The worker writes users/{uid}/subscription/current only after verifying
// the purchase token against the Play Developer API; clients can never
// write that doc (see firestore.rules), so its presence is trustworthy.
export const PRO_PRODUCT_ID = 'uttar_pro_monthly';
// Global circuit breaker: total AI calls across ALL users per UTC day.
// Per-user caps alone cannot stop a runaway bill on the shared Gemini
// project, so Standard traffic stops at AI_GLOBAL_DAILY_LIMIT (overridable
// via the AI_GLOBAL_DAILY_LIMIT env var) and Pro traffic gets +25% headroom.
// Gemini billing is enabled on the project (2026-12-31). The global cap is
// set to 300/day to match the current $5 starter budget: at roughly
// $0.006/call that is about $1.80/day worst case if traffic hits the cap.
// Cost is pay-as-you-go (Gemini 3.5 Flash: $1.50/1M input, $9/1M output
// tokens). Raise this only when the Cloud Billing budget is raised too.
// Counts live at aiGlobalUsage/{yyyy-mm-dd}.
export const AI_GLOBAL_DAILY_LIMIT = 300;

const DAY_MS = 24 * 60 * 60 * 1000;

export function aiUsageDayKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

export function aiLimitExceeded(count, limit = AI_DAILY_LIMIT) {
  return Number(count || 0) >= limit;
}

function parseTimeMs(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? ms : null;
  }
  return null;
}

/** A gift record only counts when it is exactly the Pro pack the admin sends. */
export function isValidProGift(gift) {
  return Boolean(gift)
    && gift.kind === 'uttar_pro'
    && gift.tier === 'pro'
    && Number(gift.dailyLimit) === UTTAR_PRO_DAILY_LIMIT
    && Number(gift.days) === UTTAR_PRO_GIFT_DAYS;
}

/**
 * When Pro coverage ends, given the acceptance times of valid gifts.
 * Each accepted gift adds UTTAR_PRO_GIFT_DAYS starting from the later of
 * its acceptance time and the coverage already banked — so gifts stack
 * instead of overlapping away. Pure and exported for tests.
 */
export function computeProUntilMs(acceptedAtMsList, nowMs = Date.now()) {
  const times = (acceptedAtMsList || [])
    .filter((ms) => Number.isFinite(ms) && ms <= nowMs + DAY_MS && ms >= nowMs - 366 * DAY_MS)
    .sort((a, b) => a - b);
  let until = 0;
  for (const acceptedAt of times) {
    until = Math.max(until, acceptedAt) + UTTAR_PRO_GIFT_DAYS * DAY_MS;
  }
  return until;
}

/**
 * Accepted-gift times from raw gift + notification docs. A notification
 * only counts when it was accepted AND joins to a valid gift record under
 * the same user — the app can write its own notifications, but gift
 * records are admin-only (see firestore.rules), so this join is what
 * stops a forged "accepted" notification from minting quota.
 */
export function acceptedProGiftTimes(giftsById, notifications) {
  const times = [];
  for (const n of notifications || []) {
    if (!n || n.type !== 'gift' || n.responded !== 'accepted') continue;
    const gift = n.giftId ? giftsById?.get(String(n.giftId)) : null;
    if (!isValidProGift(gift)) continue;
    const acceptedAt = parseTimeMs(n.respondedAt);
    if (acceptedAt != null) times.push(acceptedAt);
  }
  return times;
}

/**
 * Paid-coverage end (ms) from a server-written subscription doc, or 0.
 * Only the exact expected shape counts; absurd far-future expiries are
 * rejected so a corrupt doc can never mint long coverage.
 */
export function paidProUntilMs(subscription, nowMs = Date.now()) {
  if (!subscription || subscription.source !== 'play_billing') return 0;
  if (subscription.productId !== PRO_PRODUCT_ID) return 0;
  const expiry = Number(subscription.expiryTimeMs);
  if (!Number.isFinite(expiry) || expiry <= 0) return 0;
  if (expiry > nowMs + 400 * DAY_MS) return 0;
  return expiry;
}

/** Today's daily limit for a set of docs: Pro while coverage is active. */
export function limitForEntitlements(giftsById, notifications, now = new Date(), subscription = null) {
  const nowMs = now.getTime();
  const giftUntil = computeProUntilMs(acceptedProGiftTimes(giftsById, notifications), nowMs);
  const paidUntil = paidProUntilMs(subscription, nowMs);
  const proUntil = Math.max(giftUntil, paidUntil);
  const isPro = proUntil > nowMs;
  return {
    limit: isPro ? UTTAR_PRO_DAILY_LIMIT : AI_DAILY_LIMIT,
    isPro,
    proUntil: proUntil > 0 ? new Date(proUntil).toISOString() : null,
  };
}

/**
 * Reads the user's gift + notification docs and resolves today's limit.
 * Fails safe to the free limit (never above it) when Firestore is down.
 */
export async function resolveAiDailyLimit(client, uid, { now = new Date() } = {}) {
  try {
    const [giftDocs, notificationDocs, subSnap] = await Promise.all([
      client.runQuery('gifts', { parentPath: `users/${uid}`, limit: 100 }),
      client.runQuery('notifications', { parentPath: `users/${uid}`, limit: 200 }),
      client.getDoc(`users/${uid}/subscription/current`).catch(() => null),
    ]);
    const giftsById = new Map();
    for (const doc of giftDocs || []) {
      const id = doc?.path ? String(doc.path).split('/').pop() : doc?.data?.id;
      if (id) giftsById.set(String(id), doc.data || {});
    }
    const notifications = (notificationDocs || []).map((doc) => ({
      ...(doc?.data || {}),
      id: doc?.path ? String(doc.path).split('/').pop() : doc?.data?.id,
    }));
    const subscription = subSnap?.exists ? subSnap.data : null;
    return { ...limitForEntitlements(giftsById, notifications, now, subscription), degraded: false };
  } catch (error) {
    console.error('AI entitlement check failed (free limit):', error?.message || 'unknown');
    return { limit: AI_DAILY_LIMIT, isPro: false, proUntil: null, degraded: true };
  }
}

/**
 * Reads today's count and, when under the limit, increments it.
 * Returns { allowed, count, dayKey, degraded? }.
 */
export async function consumeAiQuota(client, uid, { now = new Date(), limit = AI_DAILY_LIMIT } = {}) {
  const dayKey = aiUsageDayKey(now);
  const path = `users/${uid}/aiUsage/${dayKey}`;
  try {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const snap = await client.getDoc(path);
      const count = snap.exists ? Number(snap.data?.count || 0) : 0;
      if (aiLimitExceeded(count, limit)) return { allowed: false, count, dayKey, limit };
      try {
        await client.commit([{
          op: snap.exists ? 'update' : 'create',
          path,
          precondition: snap.exists ? { updateTime: snap.updateTime } : { exists: false },
          ...(snap.exists ? { mask: ['count', 'updatedAt'] } : {}),
          fields: { count: count + 1, updatedAt: SERVER_TIMESTAMP },
        }]);
        return { allowed: true, count: count + 1, dayKey, limit };
      } catch (error) {
        // Lost a race with a concurrent request — re-read and retry once.
        if (attempt === 0 && /already exists|updateTime|precondition|FAILED_PRECONDITION/i.test(error?.message || '')) {
          continue;
        }
        throw error;
      }
    }
    return { allowed: true, count: null, dayKey, limit, degraded: true };
  } catch (error) {
    console.error('AI quota check failed (allowing):', error?.message || 'unknown');
    return { allowed: true, count: null, dayKey, limit, degraded: true };
  }
}

/**
 * Consumes one call from the global daily budget. Best-effort like the
 * per-user counter: the single hot document can lose update races under
 * concurrency, so it retries a few times and then fails open (the cap is
 * a soft budget guard, not a billing boundary).
 */
export async function consumeGlobalAiQuota(client, { now = new Date(), limit = AI_GLOBAL_DAILY_LIMIT } = {}) {
  const dayKey = aiUsageDayKey(now);
  const path = `aiGlobalUsage/${dayKey}`;
  try {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const snap = await client.getDoc(path);
      const count = snap.exists ? Number(snap.data?.count || 0) : 0;
      if (count >= limit) return { allowed: false, count, dayKey, limit };
      try {
        await client.commit([{
          op: snap.exists ? 'update' : 'create',
          path,
          precondition: snap.exists ? { updateTime: snap.updateTime } : { exists: false },
          ...(snap.exists ? { mask: ['count', 'updatedAt'] } : {}),
          fields: { count: count + 1, updatedAt: SERVER_TIMESTAMP },
        }]);
        return { allowed: true, count: count + 1, dayKey, limit };
      } catch (error) {
        if (attempt < 2 && /already exists|updateTime|precondition|FAILED_PRECONDITION/i.test(error?.message || '')) {
          continue;
        }
        throw error;
      }
    }
    return { allowed: true, count: null, dayKey, limit, degraded: true };
  } catch (error) {
    console.error('AI global quota check failed (allowing):', error?.message || 'unknown');
    return { allowed: true, count: null, dayKey, limit, degraded: true };
  }
}
