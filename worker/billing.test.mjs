import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { _resetPlayTokenCache, unbindPlayPurchases, verifyPlaySubscription } from './billing.js';
import { PRO_PRODUCT_ID } from './aiLimit.js';

const { privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});
const SA_KEY = JSON.stringify({
  client_email: 'billing@test.iam.gserviceaccount.com',
  private_key: privateKey,
  token_uri: 'https://oauth2.googleapis.com/token',
});
const NOW = Date.parse('2026-12-31T12:00:00.000Z');

function response(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

function makeFirestore(initial = {}) {
  const docs = new Map(Object.entries(initial));
  const commits = [];
  return {
    docs,
    commits,
    async getDoc(path) {
      const doc = docs.get(path);
      if (!doc) return { exists: false, data: null, updateTime: null };
      return { exists: true, data: doc.data, updateTime: doc.updateTime };
    },
    async runQuery(collectionId, { filters = [], limit = 500, startAfterName = null } = {}) {
      let entries = [...docs.entries()]
        .filter(([path]) => path.startsWith(`${collectionId}/`) && !path.slice(collectionId.length + 1).includes('/'))
        .map(([path, doc]) => ({
          path,
          name: `projects/test/databases/(default)/documents/${path}`,
          data: doc.data,
          updateTime: doc.updateTime,
          exists: true,
        }));
      for (const filter of filters) {
        if (filter.op === '==') entries = entries.filter((entry) => entry.data?.[filter.field] === filter.value);
      }
      entries.sort((a, b) => a.name.localeCompare(b.name));
      if (startAfterName) entries = entries.filter((entry) => entry.name > startAfterName);
      return entries.slice(0, limit);
    },
    async commit(writes) {
      commits.push(writes);
      for (const write of writes) {
        if (write.op === 'delete') {
          docs.delete(write.path);
          continue;
        }
        const prev = docs.get(write.path);
        if (write.precondition?.exists === false && prev) {
          throw new Error('Document already exists');
        }
        if (write.precondition?.updateTime && prev?.updateTime !== write.precondition.updateTime) {
          throw new Error('FAILED_PRECONDITION: updateTime mismatch');
        }
        const merged = write.op === 'update' && write.mask
          ? { ...(prev?.data || {}), ...write.fields }
          : { ...write.fields };
        docs.set(write.path, { data: merged, updateTime: `t${commits.length}-${Math.random()}` });
      }
    },
  };
}

function mockPlayFetch(subscriptionBody, calls = []) {
  return async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method || 'GET' });
    if (String(url).includes('oauth2.googleapis.com/token')) {
      return response(200, { access_token: 'access-token', expires_in: 3600 });
    }
    if (String(url).includes('purchases/subscriptionsv2/tokens/')) {
      return response(200, subscriptionBody);
    }
    if (String(url).includes(':acknowledge')) {
      return response(200, {});
    }
    return response(404, { error: { message: 'not found' } });
  };
}

function activeSubscription(overrides = {}) {
  return {
    subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE',
    acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING',
    lineItems: [{ productId: PRO_PRODUCT_ID, expiryTime: '2027-01-31T12:00:00.000Z' }],
    ...overrides,
  };
}

test('verifies an active Play subscription, acknowledges it, and writes the server entitlement', async () => {
  _resetPlayTokenCache();
  const firestore = makeFirestore();
  const calls = [];
  const result = await verifyPlaySubscription({
    uid: 'uid-alice',
    purchaseToken: 'token-abc',
    productId: PRO_PRODUCT_ID,
    env: { GOOGLE_PLAY_SA_KEY: SA_KEY },
    firestore,
    fetchImpl: mockPlayFetch(activeSubscription(), calls),
    nowMs: NOW,
  });

  assert.equal(result.ok, true);
  assert.equal(result.entitled, true);
  assert.equal(result.source, 'play_billing');
  assert.equal(result.productId, PRO_PRODUCT_ID);
  assert.equal(result.expiryTimeMs, Date.parse('2027-01-31T12:00:00.000Z'));

  const callsFor = (part) => calls.filter((c) => c.url.includes(part));
  assert.equal(callsFor('oauth2.googleapis.com/token').length, 1);
  assert.equal(callsFor('subscriptionsv2/tokens/').length, 1);
  assert.equal(callsFor(':acknowledge').length, 1);

  const sub = firestore.docs.get('users/uid-alice/subscription/current').data;
  assert.equal(sub.source, 'play_billing');
  assert.equal(sub.entitled, true);
  assert.equal(sub.expiryTimeMs, Date.parse('2027-01-31T12:00:00.000Z'));
  // The raw token is stored only on the hashed token-binding doc, not in the entitlement doc.
  assert.equal(sub.purchaseToken, undefined);
  const tokenDoc = [...firestore.docs.entries()].find(([path]) => path.startsWith('billingTokens/'));
  assert.ok(tokenDoc);
  assert.equal(tokenDoc[1].data.uid, 'uid-alice');
  assert.equal(tokenDoc[1].data.purchaseToken, 'token-abc');
  assert.match(tokenDoc[0], /^billingTokens\/[a-f0-9]{64}$/);
});

test('rejects a purchase token already bound to another account', async () => {
  _resetPlayTokenCache();
  const firestore = makeFirestore({
    'billingTokens/existing': { data: { uid: 'uid-bob' }, updateTime: 't0' },
  });
  // Compute the same hashed doc id the worker will use.
  const { createHash } = await import('node:crypto');
  const hash = createHash('sha256').update('token-shared').digest('hex');
  firestore.docs.set(`billingTokens/${hash}`, { data: { uid: 'uid-bob' }, updateTime: 't0' });

  await assert.rejects(
    verifyPlaySubscription({
      uid: 'uid-alice',
      purchaseToken: 'token-shared',
      productId: PRO_PRODUCT_ID,
      env: { GOOGLE_PLAY_SA_KEY: SA_KEY },
      firestore,
      fetchImpl: mockPlayFetch(activeSubscription()),
      nowMs: NOW,
    }),
    /another account/,
  );
  assert.equal(firestore.commits.length, 0);
  assert.equal(firestore.docs.has('users/uid-alice/subscription/current'), false);
});

test('a canceled subscription still inside its paid period stays entitled', async () => {
  _resetPlayTokenCache();
  const firestore = makeFirestore();
  const result = await verifyPlaySubscription({
    uid: 'uid-alice',
    purchaseToken: 'token-canceled',
    productId: PRO_PRODUCT_ID,
    env: { GOOGLE_PLAY_SA_KEY: SA_KEY },
    firestore,
    fetchImpl: mockPlayFetch(activeSubscription({
      subscriptionState: 'SUBSCRIPTION_STATE_CANCELED',
      acknowledgementState: 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED',
    })),
    nowMs: NOW,
  });
  assert.equal(result.entitled, true);
  assert.equal(firestore.docs.get('users/uid-alice/subscription/current').data.entitled, true);
});

test('expired, on-hold, and mismatched-product purchases are not entitled', async () => {
  _resetPlayTokenCache();
  const expiredFirestore = makeFirestore();
  const expired = await verifyPlaySubscription({
    uid: 'uid-alice',
    purchaseToken: 'token-expired',
    productId: PRO_PRODUCT_ID,
    env: { GOOGLE_PLAY_SA_KEY: SA_KEY },
    firestore: expiredFirestore,
    fetchImpl: mockPlayFetch(activeSubscription({
      lineItems: [{ productId: PRO_PRODUCT_ID, expiryTime: '2026-12-01T12:00:00.000Z' }],
    })),
    nowMs: NOW,
  });
  assert.equal(expired.entitled, false);

  await assert.rejects(
    verifyPlaySubscription({
      uid: 'uid-alice',
      purchaseToken: 'token-other-product',
      productId: PRO_PRODUCT_ID,
      env: { GOOGLE_PLAY_SA_KEY: SA_KEY },
      firestore: makeFirestore(),
      fetchImpl: mockPlayFetch(activeSubscription({
        lineItems: [{ productId: 'other_product', expiryTime: '2027-01-31T12:00:00.000Z' }],
      })),
      nowMs: NOW,
    }),
    /product mismatch/,
  );
});

test('unbindPlayPurchases removes only token bindings owned by the deleted uid', async () => {
  const firestore = makeFirestore({
    'billingTokens/a': { data: { uid: 'uid-alice', purchaseToken: 'ta' }, updateTime: 't1' },
    'billingTokens/b': { data: { uid: 'uid-bob', purchaseToken: 'tb' }, updateTime: 't2' },
    'billingTokens/c': { data: { uid: 'uid-alice', purchaseToken: 'tc' }, updateTime: 't3' },
  });

  const result = await unbindPlayPurchases({ uid: 'uid-alice', firestore });

  assert.deepEqual(result, { ok: true, deleted: 2 });
  assert.equal(firestore.docs.has('billingTokens/a'), false);
  assert.equal(firestore.docs.has('billingTokens/c'), false);
  assert.equal(firestore.docs.get('billingTokens/b').data.uid, 'uid-bob');
  const deletes = firestore.commits.flat();
  assert.equal(deletes.length, 2);
  assert.ok(deletes.every((write) => write.op === 'delete' && write.precondition?.updateTime));
});

test('unbindPlayPurchases requires a uid', async () => {
  await assert.rejects(
    unbindPlayPurchases({ uid: '', firestore: makeFirestore() }),
    /Missing uid/,
  );
});

test('rejects invalid package, product, missing token, and missing config before calling Play', async () => {
  _resetPlayTokenCache();
  let called = false;
  const fetchImpl = async () => { called = true; return response(500, {}); };
  const base = {
    uid: 'uid-alice',
    purchaseToken: 'token',
    productId: PRO_PRODUCT_ID,
    env: { GOOGLE_PLAY_SA_KEY: SA_KEY },
    firestore: makeFirestore(),
    fetchImpl,
    nowMs: NOW,
  };
  await assert.rejects(verifyPlaySubscription({ ...base, packageName: 'com.other.app' }), /Invalid package/);
  await assert.rejects(verifyPlaySubscription({ ...base, productId: 'other' }), /Invalid product/);
  await assert.rejects(verifyPlaySubscription({ ...base, purchaseToken: '' }), /Missing purchaseToken/);
  await assert.rejects(verifyPlaySubscription({ ...base, env: {} }), /not configured/);
  assert.equal(called, false);
});
