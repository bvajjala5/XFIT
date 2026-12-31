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

function tokenDocId(purchaseToken) {
  // Firestore doc IDs can't contain '/'. Base64url is safe.
  return stringToB64url(purchaseToken).slice(0, 120);
}

function isEntitledState(state) {
  // Active, in grace period, or on hold/canceled but still within paid period is decided by expiry.
  return state === 'SUBSCRIPTION_STATE_ACTIVE'
    || state === 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD';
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
  const tokenId = tokenDocId(purchaseToken);
  const tokenPath = `billingTokens/${tokenId}`;
  const existing = await firestore.getDoc(tokenPath).catch(() => null);
  const existingUid = existing?.exists ? existing.data?.uid : null;
  if (existingUid && existingUid !== uid) {
    throw new Error('Purchase token belongs to another account');
  }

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
    purchaseToken,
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

  await firestore.commit([
    { type: 'set', document: `users/${uid}/subscription/current`, data: subDoc, merge: false },
    { type: 'set', document: tokenPath, data: tokenDoc, merge: true },
  ]);

  return { ok: true, entitled, expiryTimeMs, state, source: 'play_billing', productId: PRO_PRODUCT_ID };
}
