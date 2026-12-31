export const PRO_PLAN_QUERY_ROOT = 'pro-plan';

function normalizeUid(uid) {
  if (typeof uid === 'string') {
    const trimmed = uid.trim();
    return trimmed || null;
  }
  if (typeof uid === 'number' && Number.isFinite(uid)) return String(uid);
  return null;
}

/**
 * React Query key for one account's plan. Always uid-scoped so one user's
 * cached plan can never be read as another's; a missing uid keys to null
 * and the query stays disabled.
 */
export function proPlanQueryKey(uid) {
  return [PRO_PLAN_QUERY_ROOT, normalizeUid(uid)];
}

/**
 * Invalidate (and refetch active) the signed-in user's plan query. No-op
 * when there is no uid, so a signed-out or switching account never touches
 * another user's cache entry. Resolves true when a refresh was requested.
 */
export function refreshProPlan(queryClient, uid) {
  const target = normalizeUid(uid);
  if (!queryClient || typeof queryClient.invalidateQueries !== 'function' || !target) {
    return Promise.resolve(false);
  }
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: proPlanQueryKey(target), exact: true }),
    queryClient.invalidateQueries({ queryKey: ['ai-usage', target] }),
  ]).then(() => true, () => false);
}

/**
 * Drop cached plans for every uid except `keepUid` (pass null on sign-out).
 * Called when the auth uid changes so a previous account's plan is not left
 * sitting in memory.
 */
export function clearOtherProPlanCaches(queryClient, keepUid = null) {
  if (!queryClient || typeof queryClient.removeQueries !== 'function') return;
  const keep = normalizeUid(keepUid);
  queryClient.removeQueries({
    predicate: (query) => Array.isArray(query?.queryKey)
      && [PRO_PLAN_QUERY_ROOT, 'ai-usage'].includes(query.queryKey[0])
      && normalizeUid(query.queryKey[1]) !== keep,
  });
}

// The notification write is only a response. Only a fresh server plan
// (including the admin-issued gift) can change the displayed tier.
export async function saveGiftResponse(client, uid, write) {
  if (!uid || !await write()) return false;
  // A first-load read without cached data can otherwise finish after the
  // write and be reused by invalidateQueries.
  await client.cancelQueries({ queryKey: proPlanQueryKey(uid), exact: true });
  await refreshProPlan(client, uid);
  return true;
}

/**
 * True when freshly fetched server notifications contain a gift this device
 * has not seen yet, or a gift whose response changed elsewhere (accepted on
 * another device, or a local write that never reached the server).
 */
export function hasNewGiftActivity(previousNotifications = [], serverNotifications = []) {
  const previousById = new Map();
  for (const n of previousNotifications || []) {
    if (n?.id) previousById.set(String(n.id), n);
  }
  for (const n of serverNotifications || []) {
    if (!n || n.dismissed || n.type !== 'gift' || !n.id) continue;
    const previous = previousById.get(String(n.id));
    if (!previous) return true;
    if (String(previous.responded || '') !== String(n.responded || '')) return true;
    if (String(previous.respondedAt || '') !== String(n.respondedAt || '')) return true;
  }
  return false;
}

/** Merge server notification docs into the local list, keeping local UI flags. */
export function mergeNotifications(previous = [], server = []) {
  const byId = new Map((previous || []).filter((n) => n?.id).map((n) => [n.id, n]));
  for (const n of server || []) {
    if (!n?.id) continue;
    const existing = byId.get(n.id) || {};
    byId.set(n.id, {
      ...existing,
      ...n,
      responded: n.responded || null,
      respondedAt: n.respondedAt || null,
      status: n.status || null,
      dismissed: existing.dismissed || n.dismissed || false,
      popupDismissed: existing.popupDismissed || n.popupDismissed || false,
    });
  }
  return Array.from(byId.values()).filter((n) => !n.dismissed);
}
