// Minimal Firestore REST client for the social endpoints (Option B: no
// Blaze plan, so no Cloud Functions). Auth is a service-account OAuth2
// token minted with WebCrypto (RS256 JWT -> oauth2 token exchange), the
// same pattern worker/auth.js uses with Google's public keys in reverse.
// All network calls go through an injectable fetchImpl for unit tests.

export const SERVER_TIMESTAMP = Symbol('serverTimestamp');

export class FirestoreRestError extends Error {
  constructor(message, { rpcStatus = null, httpStatus = 0 } = {}) {
    super(message);
    this.name = 'FirestoreRestError';
    this.rpcStatus = rpcStatus;
    this.httpStatus = httpStatus;
  }
}

function bytesToB64url(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function stringToB64url(text) {
  return bytesToB64url(new TextEncoder().encode(text));
}

function pemToDer(pem) {
  const base64 = pem
    .replace(/-----BEGIN [^-]+-----/g, '')
    .replace(/-----END [^-]+-----/g, '')
    .replace(/\s+/g, '');
  const binary = atob(base64);
  return Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
}

export function parseServiceAccount(jsonText) {
  const parsed = JSON.parse(jsonText);
  if (!parsed.client_email || !parsed.private_key || !parsed.project_id) {
    throw new Error('Service account JSON is missing required fields');
  }
  return {
    clientEmail: parsed.client_email,
    privateKeyPem: parsed.private_key,
    projectId: parsed.project_id,
    tokenUri: parsed.token_uri || 'https://oauth2.googleapis.com/token',
  };
}

let cachedToken = null;
let cachedTokenFlight = null;

export async function mintAccessToken(serviceAccount, { fetchImpl = fetch, nowMs = Date.now() } = {}) {
  const nowSec = Math.floor(nowMs / 1000);
  if (cachedToken && cachedToken.expiresAtMs > nowMs + 60_000) {
    return cachedToken.accessToken;
  }
  if (cachedTokenFlight) return cachedTokenFlight;

  cachedTokenFlight = (async () => {
    const header = stringToB64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const claims = stringToB64url(JSON.stringify({
      iss: serviceAccount.clientEmail,
      scope: 'https://www.googleapis.com/auth/datastore',
      aud: serviceAccount.tokenUri,
      exp: nowSec + 3600,
      iat: nowSec,
    }));
    const key = await crypto.subtle.importKey(
      'pkcs8',
      pemToDer(serviceAccount.privateKeyPem),
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['sign'],
    );
    const signature = await crypto.subtle.sign(
      'RSASSA-PKCS1-v1_5',
      key,
      new TextEncoder().encode(`${header}.${claims}`),
    );
    const assertion = `${header}.${claims}.${bytesToB64url(new Uint8Array(signature))}`;
    const res = await fetchImpl(serviceAccount.tokenUri, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion,
      }).toString(),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body.access_token) {
      throw new FirestoreRestError(`Token exchange failed (${res.status})`, { httpStatus: res.status });
    }
    cachedToken = {
      accessToken: body.access_token,
      expiresAtMs: nowMs + (Number(body.expires_in) || 3600) * 1000,
    };
    return cachedToken.accessToken;
  })();

  try {
    return await cachedTokenFlight;
  } finally {
    cachedTokenFlight = null;
  }
}

export function _resetTokenCache() {
  cachedToken = null;
  cachedTokenFlight = null;
}

// --- Typed value codec -----------------------------------------------------

export function encodeValue(value) {
  if (value === SERVER_TIMESTAMP) return SERVER_TIMESTAMP;
  if (value === null || value === undefined) return { nullValue: null };
  if (typeof value === 'string') return { stringValue: value };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') {
    return Number.isInteger(value)
      ? { integerValue: String(value) }
      : { doubleValue: value };
  }
  if (value instanceof Date) return { timestampValue: value.toISOString() };
  if (Array.isArray(value)) {
    return { arrayValue: { values: value.map((item) => encodeValue(item)) } };
  }
  if (typeof value === 'object') {
    const fields = {};
    for (const [key, entry] of Object.entries(value)) {
      const encoded = encodeValue(entry);
      if (encoded !== SERVER_TIMESTAMP) fields[key] = encoded;
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(value) };
}

export function decodeValue(value) {
  if (!value || typeof value !== 'object') return null;
  if ('nullValue' in value) return null;
  if ('stringValue' in value) return value.stringValue;
  if ('booleanValue' in value) return value.booleanValue;
  if ('integerValue' in value) return Number(value.integerValue);
  if ('doubleValue' in value) return Number(value.doubleValue);
  if ('timestampValue' in value) return value.timestampValue;
  if ('arrayValue' in value) return (value.arrayValue.values || []).map(decodeValue);
  if ('mapValue' in value) return decodeFields(value.mapValue.fields || {});
  return null;
}

export function decodeFields(fields = {}) {
  const out = {};
  for (const [key, value] of Object.entries(fields)) out[key] = decodeValue(value);
  return out;
}

// Builds a :commit request body from high-level writes:
// { op:'create'|'update'|'delete', path, fields?, mask?, precondition? }
// SERVER_TIMESTAMP field values become REQUEST_TIME transforms.
export function buildCommitBody(writes, projectId) {
  const prefix = `projects/${projectId}/databases/(default)/documents/`;
  return {
    writes: writes.map((write) => {
      const name = prefix + write.path;
      const currentDocument = write.precondition
        ? (write.precondition.exists === false
          ? { exists: false }
          : { updateTime: write.precondition.updateTime })
        : undefined;
      if (write.op === 'delete') {
        return { delete: name, ...(currentDocument ? { currentDocument } : {}) };
      }
      const fields = {};
      const transforms = [];
      for (const [key, value] of Object.entries(write.fields || {})) {
        if (value === SERVER_TIMESTAMP) {
          transforms.push({ fieldPath: key, setToServerValue: 'REQUEST_TIME' });
        } else {
          fields[key] = encodeValue(value);
        }
      }
      for (const transform of write.transforms || []) {
        transforms.push({
          fieldPath: transform.field,
          increment: encodeValue(transform.increment),
        });
      }
      const update = { name, fields };
      return {
        update,
        // updateMask is a sibling of `update` in the REST Write message,
        // not a field of the Document inside it. It only applies to
        // updates: a create carries the full field set, and sending a
        // mask there would ask Firestore to delete absent fields.
        ...(write.op === 'update' && write.mask?.length
          ? { updateMask: { fieldPaths: write.mask } }
          : {}),
        ...(transforms.length ? { updateTransforms: transforms } : {}),
        ...(currentDocument ? { currentDocument } : {}),
      };
    }),
  };
}

const QUERY_OPS = {
  '==': 'EQUAL',
  '>=': 'GREATER_THAN_OR_EQUAL',
  '<=': 'LESS_THAN_OR_EQUAL',
  '>': 'GREATER_THAN',
  '<': 'LESS_THAN',
  'array-contains': 'ARRAY_CONTAINS',
};

export function createFirestoreRestClient({ env, fetchImpl = fetch }) {
  const projectId = env.FIREBASE_PROJECT_ID;
  const apiBase = (env.FIRESTORE_API_BASE || 'https://firestore.googleapis.com').replace(/\/$/, '');
  const isEmulator = apiBase.includes('127.0.0.1') || apiBase.includes('localhost');
  let serviceAccount = null;

  async function accessToken() {
    if (isEmulator) return 'owner';
    if (!serviceAccount) {
      serviceAccount = parseServiceAccount(env.FIREBASE_SERVICE_ACCOUNT_JSON);
    }
    return mintAccessToken(serviceAccount, { fetchImpl });
  }

  async function request(method, urlPath, body) {
    const token = await accessToken();
    const res = await fetchImpl(`${apiBase}${urlPath}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const parsed = await res.json().catch(() => ({}));
    return { res, parsed };
  }

  function docUrl(path) {
    return `/v1/projects/${projectId}/databases/(default)/documents/${path}`;
  }

  function toDocResult(document) {
    if (!document) return { exists: false, data: null, updateTime: null, name: null };
    const marker = '/documents/';
    const name = document.name;
    return {
      exists: true,
      data: decodeFields(document.fields || {}),
      updateTime: document.updateTime || null,
      name,
      path: name.slice(name.indexOf(marker) + marker.length),
    };
  }

  return {
    projectId,
    async getDoc(path) {
      const { res, parsed } = await request('GET', docUrl(path));
      if (res.status === 404) return { exists: false, data: null, updateTime: null, name: null };
      if (!res.ok) {
        throw new FirestoreRestError(parsed?.error?.message || `getDoc failed (${res.status})`, {
          rpcStatus: parsed?.error?.status || null,
          httpStatus: res.status,
        });
      }
      return toDocResult(parsed);
    },

    async commit(writes) {
      const body = buildCommitBody(writes, projectId);
      const { res, parsed } = await request(
        'POST',
        `/v1/projects/${projectId}/databases/(default)/documents:commit`,
        body,
      );
      if (!res.ok) {
        throw new FirestoreRestError(parsed?.error?.message || `commit failed (${res.status})`, {
          rpcStatus: parsed?.error?.status || null,
          httpStatus: res.status,
        });
      }
      return parsed;
    },

    async runQuery(collectionId, { filters = [], orderByName = false, limit = 500, startAfterName = null, parentPath = null } = {}) {
      const structuredQuery = {
        from: [{ collectionId }],
        limit,
      };
      if (filters.length) {
        structuredQuery.where = {
          compositeFilter: {
            op: 'AND',
            filters: filters.map((filter) => ({
              fieldFilter: {
                field: { fieldPath: filter.field },
                op: QUERY_OPS[filter.op] || 'EQUAL',
                value: encodeValue(filter.value),
              },
            })),
          },
        };
      }
      if (orderByName) {
        structuredQuery.orderBy = [{ field: { fieldPath: '__name__' }, direction: 'ASCENDING' }];
      }
      if (startAfterName) {
        structuredQuery.startAt = { values: [{ referenceValue: startAfterName }] };
      }
      // Firestore REST binds the parent to the URL, including for nested collections.
      const parent = parentPath ? '/' + parentPath.split('/').map(encodeURIComponent).join('/') : '';
      const { res, parsed } = await request(
        'POST',
        `/v1/projects/${projectId}/databases/(default)/documents${parent}:runQuery`,
        { structuredQuery },
      );
      if (!res.ok) {
        throw new FirestoreRestError(parsed?.error?.message || `runQuery failed (${res.status})`, {
          rpcStatus: parsed?.error?.status || null,
          httpStatus: res.status,
        });
      }
      return (Array.isArray(parsed) ? parsed : [])
        .filter((entry) => entry.document)
        .map((entry) => toDocResult(entry.document));
    },
  };
}
