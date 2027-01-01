// Google Play Billing verification for Uttar Pro subscriptions.
// The Worker verifies purchase tokens with the Play Developer API and
// writes users/{uid}/subscription/current (server-only doc). Clients
// never grant Pro themselves.

import { SERVER_TIMESTAMP } from './social/firestoreRest.js';
import { PRO_PRODUCT_ID } from './aiLimit.js';

const PLAY_SCOPE = 'https://www.googleapis.com/auth/androidpublisher';
const PACKAGE_NAME = 'com.uttar.fitness';

function bytesToB64url(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function stringToB64url(text) { return bytesToB64url(new TextEncoder().encode(text)); }
function pemToDer(pem) {
  const base64 = pem.replace(/-----BEGIN [^-]+-----/g, '').replace(/-----END [^-]+-----/g, '').replace(/\s+/g, '');
  const binary = atob(base64);
  return Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
}

function parseServiceAccount(jsonText) {
  const parsed = typeof jsonText === 'string' ? JSON.parse(jsonText) : jsonText;
  if (!parsed.client_email || !parsed.private_key) throw new Error('Play service account JSON missing fields');
  return {
    clientEmail: parsed.client_email,
    privateKeyPem: parsed.private_key,
    tokenUri: parsed.token_uri || 'https://oauth2.googleapis.com/token',
  };
}

let cached = null;
async function getAccessToken(saJson, { fetchImpl = fetch, nowMs = Date.now() } = {}) {
  if (cached && cached.exp > nowMs + 60_000) return cached.token;
  const sa = parseServiceAccount(saJson);
  const nowSec = Math.floor(nowMs / 1000);
  const header = stringToB64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = stringToB64url(JSON.stringify({
    iss: sa.clientEmail,
    scope: PLAY_SCOPE,
    aud: sa.tokenUri,
    exp: nowSec + 3600,
    iat: nowSec,
  }));
  const key = await crypto.subtle.importKey('pkcs8', pemToDer(sa.privateKeyPem), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${header}.${claims}`));
  const assertion = `${header}.${claims}.${bytesToB64url(new Uint8Array(sig))}`;
  const res = await fetchImpl(sa.tokenUri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }).toString(),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.access_token) throw new Error(`Play token exchange failed (${res.status})`);
  cached = { token: body.access_token, exp: nowMs + (Number(body.expires_in) || 3600) * 1000 };
  return cached.token;
}

export function _resetPlayTokenCache() { cached = null; }

async function tokenDocId(purchaseToken) {
  // Hash the token so long tokens never collide when used as a Firestore doc ID.
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(purchaseToken)));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function isEntitledState(state) {
  // Active, in grace period, or canceled-but-still-in-paid-period (expiry decides).
  return state === 'SUBSCRIPTION_STATE_ACTIVE'
    || state === 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD'
    || state === 'SUBSCRIPTION_STATE_CANCELED';
}

function parseExpiryMs(subscription) {
  // subscriptionsv2: lineItems[].expiryTime
  const items = Array.isArray(subscription?.lineItems) ? subscription.lineItems : [];
  let max = 0;
  for (const item of items) {
    const ms = Date.parse(item?.expiryTime || '');
    if (Number.isFinite(ms) && ms > max) max = ms;
  }
  return max || 0;
}

function productIds(subscription) {
  const items = Array.isArray(subscription?.lineItems) ? subscription.lineItems : [];
  return items.map((i) => i?.productId).filter(Boolean);
}

export async function verifyPlaySubscription({
  uid,
  purchaseToken,
  productId,
  packageName = PACKAGE_NAME,
  env,
  firestore,
  fetchImpl = fetch,
  nowMs = Date.now(),
}) {
  if (!uid) throw new Error('Missing uid');
  if (!purchaseToken || typeof purchaseToken !== 'string') throw new Error('Missing purchaseToken');
  if (packageName !== PACKAGE_NAME) throw new Error('Invalid package');
  if (productId !== PRO_PRODUCT_ID) throw new Error('Invalid product');
  if (!env?.GOOGLE_PLAY_SA_KEY) throw new Error('Play billing not configured');

  const accessToken = await getAccessToken(env.GOOGLE_PLAY_SA_KEY, { fetchImpl, nowMs });
  const base = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${encodeURIComponent(packageName)}/purchases/subscriptionsv2/tokens/${encodeURIComponent(purchaseToken)}`;
  const res = await fetchImpl(base, { headers: { Authorization: `Bearer ${accessToken}` } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = body?.error?.message || `Play verify failed (${res.status})`;
    const err = new Error(msg);
    err.status = res.status;
    throw err;
  }

  const ids = productIds(body);
  if (!ids.includes(PRO_PRODUCT_ID)) throw new Error('Purchase product mismatch');
  const expiryTimeMs = parseExpiryMs(body);
  const state = String(body?.subscriptionState || '');
  const entitled = isEntitledState(state) && expiryTimeMs > nowMs;
  const acknowledged = body?.acknowledgementState === 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED';

  // Bind token to a uid to prevent token replay on another account.
  const tokenId = await tokenDocId(purchaseToken);
  const tokenPath = `billingTokens/${tokenId}`;

  // Acknowledge if needed (best effort, only for entitled/valid purchases).
  if (!acknowledged && entitled) {
    try {
      const ackUrl = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${encodeURIComponent(packageName)}/purchases/subscriptions/${encodeURIComponent(PRO_PRODUCT_ID)}/tokens/${encodeURIComponent(purchaseToken)}:acknowledge`;
      await fetchImpl(ackUrl, { method: 'POST', headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' }, body: '{}' });
    } catch {
      // non-fatal; verification still valid
    }
  }

  const subDoc = {
    source: 'play_billing',
    productId: PRO_PRODUCT_ID,
    packageName,
    subscriptionState: state,
    expiryTimeMs,
    entitled,
    linkedPurchaseToken: body?.linkedPurchaseToken || null,
    updatedAt: SERVER_TIMESTAMP,
    verifiedAtMs: nowMs,
    uid,
  };
  const tokenDoc = {
    uid,
    productId: PRO_PRODUCT_ID,
    packageName,
    purchaseToken,
    updatedAt: SERVER_TIMESTAMP,
  };
  const subPath = `users/${uid}/subscription/current`;

  // Atomic bind + entitlement write with optimistic concurrency. If a
  // concurrent request binds the same token to another account, the
  // precondition fails and the retry rejects.
  let lastError = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const [existing, subExisting] = await Promise.all([
      firestore.getDoc(tokenPath),
      firestore.getDoc(subPath),
    ]);
    if (existing?.exists && existing.data?.uid && existing.data.uid !== uid) {
      throw new Error('Purchase token belongs to another account');
    }
    const tokenWrite = existing?.exists
      ? {
        op: 'update',
        path: tokenPath,
        precondition: { updateTime: existing.updateTime },
        mask: ['uid', 'productId', 'packageName', 'purchaseToken', 'updatedAt'],
        fields: tokenDoc,
      }
      : {
        op: 'create',
        path: tokenPath,
        precondition: { exists: false },
        fields: tokenDoc,
      };
    const subWrite = subExisting?.exists
      ? {
        op: 'update',
        path: subPath,
        precondition: { updateTime: subExisting.updateTime },
        fields: subDoc,
      }
      : {
        op: 'create',
        path: subPath,
        precondition: { exists: false },
        fields: subDoc,
      };
    try {
      await firestore.commit([subWrite, tokenWrite]);
      return { ok: true, entitled, expiryTimeMs, state, source: 'play_billing', productId: PRO_PRODUCT_ID };
    } catch (error) {
      lastError = error;
      if (!/already exists|updateTime|precondition|FAILED_PRECONDITION/i.test(String(error?.message || ''))) throw error;
    }
  }
  throw lastError || new Error('Could not update subscription');
}

// Remove Play purchase-token bindings owned by a deleted account so a future
// account on the same Google Play profile can restore the subscription.
export async function unbindPlayPurchases({ uid, firestore }) {
  if (!uid) throw new Error('Missing uid');
  let deleted = 0;
  let startAfterName = null;
  for (let page = 0; page < 20; page += 1) {
    const docs = await firestore.runQuery('billingTokens', {
      filters: [{ field: 'uid', op: '==', value: uid }],
      orderByName: true,
      limit: 200,
      ...(startAfterName ? { startAfterName } : {}),
    });
    if (!docs.length) break;
    const writes = docs
      .filter((doc) => doc?.path && doc?.data?.uid === uid)
      .map((doc) => ({
        op: 'delete',
        path: doc.path,
        ...(doc.updateTime ? { precondition: { updateTime: doc.updateTime } } : {}),
      }));
    if (writes.length) {
      await firestore.commit(writes);
      deleted += writes.length;
    }
    if (docs.length < 200) break;
    startAfterName = docs[docs.length - 1].name;
  }
  return { ok: true, deleted };
}
