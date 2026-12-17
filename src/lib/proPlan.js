// Client-side mirror of the worker's Uttar Pro entitlement logic
// (worker/aiLimit.js) for showing the current plan on Profile. Display
// only — the worker is authoritative and re-validates server-side.
//
// Free plan: 50 AI uses/day. Uttar Pro: 500/day. A gifted Pro pack lasts
// 30 days from acceptance; accepted gifts stack (each adds 30 days onto
// the coverage already banked). A subscription will sell the same Pro.
export const FREE_DAILY_AI_LIMIT = 50;
export const UTTAR_PRO_DAILY_LIMIT = 500;
export const UTTAR_PRO_GIFT_DAYS = 30;
export const PRO_PRODUCT_ID = 'uttar_pro_monthly';

const DAY_MS = 24 * 60 * 60 * 1000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function parseTimeMs(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? ms : null;
  }
  return null;
}

/** Only the exact pack the admin/worker issue counts — same rule as the worker. */
export function isValidProGift(gift) {
  return Boolean(gift)
    && gift.kind === 'uttar_pro'
    && gift.tier === 'pro'
    && Number(gift.dailyLimit) === UTTAR_PRO_DAILY_LIMIT
    && Number(gift.days) === UTTAR_PRO_GIFT_DAYS;
}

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

/** Paid-coverage end (ms) from the server-written subscription doc, or 0. */
export function paidProUntilMs(subscription, nowMs = Date.now()) {
  if (!subscription || subscription.source !== 'play_billing') return 0;
  if (subscription.productId !== PRO_PRODUCT_ID) return 0;
  const expiry = Number(subscription.expiryTimeMs);
  if (!Number.isFinite(expiry) || expiry <= 0 || expiry > nowMs + 400 * DAY_MS) return 0;
  return expiry;
}

/**
 * @param {Array<object>} gifts gift docs ({ id, ...fields })
 * @param {Array<object>} notifications notification docs ({ id, type, giftId, responded, respondedAt })
 * @param {object|null} subscription server-written users/{uid}/subscription/current doc
 * @returns {{ plan: 'pro'|'free', dailyLimit: number, proUntil: Date|null, daysLeft: number, subscriptionUntil: Date|null, viaPaid: boolean }}
 */
export function planSummary(gifts = [], notifications = [], now = new Date(), subscription = null) {
  const giftsById = new Map();
  for (const gift of gifts || []) {
    if (gift?.id) giftsById.set(String(gift.id), gift);
  }
  const acceptedAt = [];
  for (const n of notifications || []) {
    if (!n || n.type !== 'gift' || n.responded !== 'accepted') continue;
    if (!isValidProGift(giftsById.get(String(n.giftId || '')))) continue;
    const ms = parseTimeMs(n.respondedAt);
    if (ms != null) acceptedAt.push(ms);
  }
  const nowMs = now.getTime();
  const paidUntil = paidProUntilMs(subscription, nowMs);
  const until = Math.max(computeProUntilMs(acceptedAt, nowMs), paidUntil);
  const isPro = until > nowMs;
  return {
    plan: isPro ? 'pro' : 'free',
    dailyLimit: isPro ? UTTAR_PRO_DAILY_LIMIT : FREE_DAILY_AI_LIMIT,
    proUntil: until > 0 ? new Date(until) : null,
    daysLeft: isPro ? Math.max(1, Math.ceil((until - nowMs) / DAY_MS)) : 0,
    subscriptionUntil: paidUntil > 0 ? new Date(paidUntil) : null,
    viaPaid: paidUntil > nowMs,
  };
}

/** Deterministic "1 Jul 2026" (UTC date of the coverage end). */
export function formatProEndsOn(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '';
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}
