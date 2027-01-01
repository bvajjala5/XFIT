// Uttar Fitness AI proxy — keeps the Gemini key on the server and only serves signed-in Uttar Fitness users.
// Secrets/vars (see wrangler.toml + README):
//   GEMINI_API_KEY      (secret)  your Google AI Studio key
//   FIREBASE_PROJECT_ID (var)     your Firebase project id
//   ALLOWED_ORIGINS     (var)     comma-separated list of allowed site origins
//   GEMINI_MODEL        (var, optional) defaults to gemini-3.5-flash

import { verifyFirebaseToken } from './auth.js';
import { createFirestoreRestClient } from './social/firestoreRest.js';
import { createSocialHandlers } from './social/handlers.js';
import { unbindPlayPurchases, verifyPlaySubscription } from './billing.js';
import {
  AI_GLOBAL_DAILY_LIMIT,
  consumeAiQuota,
  consumeGlobalAiQuota,
  resolveAiDailyLimit,
} from './aiLimit.js';

const MAX_BODY_CHARS = 2_000_000;
const MAX_MESSAGES = 20;
const MAX_MESSAGE_CHARS = 6000;
// The chat system prompt embeds the full app guide plus per-user context
// (~7-9k chars). 16k leaves headroom while still bounding abuse payloads;
// the app also caps its context defensively.
const MAX_SYSTEM_CHARS = 16000;
const MAX_OUTPUT_TOKENS = 2000;
// Bound every Gemini attempt so one slow model cannot consume the client's
// 20s timeout. The loop also shares one deadline across model fallbacks.
const GEMINI_ATTEMPT_TIMEOUT_MS = 9000;
const GEMINI_TOTAL_TIMEOUT_MS = 16000;
// Form checks send one compressed camera frame. 1.5 MB of base64 is roughly a
// 1.1 MB image — far more than the app's 720px JPEGs ever produce.
const MAX_IMAGE_BASE64 = 1_500_000;

// Best-effort per-isolate abuse limiter (resets when the isolate recycles). For hard limits,
// add Cloudflare's Rate Limiting rules in the dashboard for this Worker's route.
const RATE_WINDOW_MS = 60_000;
const RATE_MAX = 10;
const hits = new Map();
function rateLimited(uid) {
  const now = Date.now();
  const recent = (hits.get(uid) || []).filter((t) => now - t < RATE_WINDOW_MS);
  if (recent.length >= RATE_MAX) {
    hits.set(uid, recent);
    return true;
  }
  recent.push(now);
  hits.set(uid, recent);
  if (hits.size > 5000) hits.clear();
  return false;
}

function allowedOrigins(env) {
  return (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
}

function corsHeaders(origin, env) {
  const ok = origin && allowedOrigins(env).includes(origin);
  return {
    ...(ok ? { 'Access-Control-Allow-Origin': origin } : {}),
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function json(body, status, cors = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...cors },
  });
}

async function authenticate(request, env) {
  const auth = request.headers.get('Authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  const { uid } = await verifyFirebaseToken(token, env.FIREBASE_PROJECT_ID);
  return uid;
}

// Gemini needs: first turn from the user, strictly alternating roles.
function toGeminiContents(messages) {
  const contents = messages
    .filter((m) => m && typeof m.content === 'string' && m.content.trim())
    .map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content.slice(0, MAX_MESSAGE_CHARS) }],
    }));
  if (contents.length === 0 || contents[0].role !== 'user') {
    contents.unshift({ role: 'user', parts: [{ text: 'Hello' }] });
  }
  const fixed = [contents[0]];
  for (let i = 1; i < contents.length; i += 1) {
    if (contents[i].role === fixed[fixed.length - 1].role) {
      fixed.push({ role: contents[i].role === 'user' ? 'model' : 'user', parts: [{ text: '...' }] });
    }
    fixed.push(contents[i]);
  }
  return fixed;
}

function resetsIn(now = new Date()) {
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
  const totalMin = Math.ceil(Math.max(0, next - now) / 60000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function aiResetMessage(now = new Date(), isPro = false) {
  return `You've reached today's ${isPro ? 'Uttar Pro' : 'Standard'} AI limit. It resets in ${resetsIn(now)} (midnight UTC). Workouts, logging, and everything else still work.`;
}

function aiGlobalResetMessage(now = new Date()) {
  return `Uttar AI has reached today's overall limit across all accounts. It resets in ${resetsIn(now)} (midnight UTC). Workouts, logging, and everything else still work. Please try again tomorrow.`;
}

async function handleGenerate(request, env, cors, uid) {
  if (rateLimited(uid)) {
    return json({ error: 'Too many requests — try again in a minute.', code: 'AI_RATE_LIMITED' }, 429, cors);
  }
  // Per-user daily allowance so one account cannot drain the shared quota.
  // Uttar Pro (paid plan or an accepted admin gift) raises today's cap;
  // the entitlement read fails safe to the free limit.
  let isPro = false;
  try {
    const client = createFirestoreRestClient({ env });
    const entitlement = await resolveAiDailyLimit(client, uid);
    isPro = entitlement.isPro === true;
    // Global budget guard runs before the per-user counter so a globally
    // exhausted day does not burn anyone's personal allowance. Pro gets
    // a higher hard ceiling; the base cap is tunable via env var.
    const envGlobal = Number.parseInt(env.AI_GLOBAL_DAILY_LIMIT, 10);
    const baseGlobal = Number.isFinite(envGlobal) && envGlobal > 0 ? envGlobal : AI_GLOBAL_DAILY_LIMIT;
    const globalQuota = await consumeGlobalAiQuota(client, {
      limit: isPro ? baseGlobal + Math.max(50, Math.floor(baseGlobal / 4)) : baseGlobal,
    });
    if (!globalQuota.allowed) {
      console.error('AI global daily budget reached', { count: globalQuota.count, limit: globalQuota.limit });
      return json(
        { error: aiGlobalResetMessage(), code: 'AI_GLOBAL_LIMIT' },
        429,
        cors,
      );
    }
    const quota = await consumeAiQuota(client, uid, { limit: entitlement.limit });
    if (!quota.allowed) {
      return json(
        { error: aiResetMessage(new Date(), isPro), code: 'AI_DAILY_LIMIT' },
        429,
        cors,
      );
    }
  } catch {
    // consumeAiQuota fails open internally; this only guards client setup.
  }

  const raw = await request.text();
  if (raw.length > MAX_BODY_CHARS) return json({ error: 'Request too large' }, 413, cors);
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: 'Invalid JSON' }, 400, cors);
  }
  const { system, messages, maxTokens, image } = body || {};
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > MAX_MESSAGES) {
    return json({ error: 'Invalid messages' }, 400, cors);
  }
  if (system != null && (typeof system !== 'string' || system.length > MAX_SYSTEM_CHARS)) {
    return json({ error: 'Invalid system prompt' }, 400, cors);
  }

  let imagePart = null;
  if (image != null) {
    if (
      typeof image !== 'object' ||
      typeof image.data !== 'string' ||
      typeof image.mimeType !== 'string' ||
      !/^image\/(jpeg|png|webp)$/.test(image.mimeType)
    ) {
      return json({ error: 'Invalid image' }, 400, cors);
    }
    if (image.data.length > MAX_IMAGE_BASE64) {
      return json({ error: 'Image too large' }, 413, cors);
    }
    imagePart = { inline_data: { mime_type: image.mimeType, data: image.data } };
  }

  if (!env.GEMINI_API_KEY) return json({ error: 'AI is not configured on the server.' }, 500, cors);

  const outTokens = Math.min(Math.max(parseInt(maxTokens, 10) || 1000, 1), MAX_OUTPUT_TOKENS);
  const models = [...new Set([env.GEMINI_MODEL, 'gemini-3.5-flash', 'gemini-3.1-flash-lite'].filter(Boolean))];
  const contents = toGeminiContents(messages);
  if (imagePart) contents[0].parts.unshift(imagePart);
  const deadline = Date.now() + GEMINI_TOTAL_TIMEOUT_MS;
  const callGemini = async (model, generationConfig, timeoutMs) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(1000, timeoutMs));
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
          body: JSON.stringify({
            contents,
            ...(system && { system_instruction: { parts: [{ text: system }] } }),
            generationConfig,
          }),
          signal: controller.signal,
        }
      );
      return { res, data: await res.json().catch(() => ({})) };
    } catch (error) {
      const status = error?.name === 'AbortError' ? 408 : 0;
      return { res: { ok: false, status }, data: { error: { message: error?.message || 'Request failed' } } };
    } finally {
      clearTimeout(timer);
    }
  };

  let geminiRes = { ok: false, status: 0 };
  let data = {};
  for (const model of models) {
    const remaining = deadline - Date.now();
    if (remaining <= 1000) break;
    const timeoutMs = Math.min(GEMINI_ATTEMPT_TIMEOUT_MS, remaining);
    let attempt = await callGemini(model, {
      maxOutputTokens: outTokens,
      temperature: 0.7,
      thinkingConfig: { thinkingBudget: 0 },
    }, timeoutMs);
    // Some models reject disabling thinking; retry once without the hint.
    if (attempt.res.status === 400 && Date.now() + 1000 < deadline) {
      const retryRemaining = deadline - Date.now();
      attempt = await callGemini(
        model,
        { maxOutputTokens: outTokens, temperature: 0.7 },
        Math.min(GEMINI_ATTEMPT_TIMEOUT_MS, retryRemaining),
      );
    }
    ({ res: geminiRes, data } = attempt);
    if (geminiRes.ok) break;
    console.error('Gemini error', model, geminiRes.status, JSON.stringify(data?.error || {}));
    // 408 is our own timeout: try the next model. Real client errors (4xx except
    // 429) will not succeed on another model, so fail fast.
    if (geminiRes.status !== 429 && geminiRes.status !== 408 && geminiRes.status < 500 && geminiRes.status !== 0) break;
  }

  if (!geminiRes.ok) {
    const errMsg = String(data?.error?.message || data?.error?.status || '').toLowerCase();
    const quotaHit = geminiRes.status === 429 || /quota|resource.?exhausted|rate.?limit|too many requests/.test(errMsg);
    if (quotaHit) {
      // Provider-side rate limit/overload (paid tier has no daily free quota).
      // Do not tell the user they hit their own daily allowance here.
      return json({
        error: 'Uttar AI is getting a lot of requests right now. Please try again in a moment.',
        code: 'AI_PROVIDER_LIMITED',
      }, 429, cors);
    }
    return json({ error: 'Uttar AI is busy right now. Please try again in a moment.', code: 'AI_PROVIDER_UNAVAILABLE' }, 502, cors);
  }
  const text = (data.candidates?.[0]?.content?.parts || [])
    .map((p) => p?.text || '')
    .join('')
    .trim();
  if (!text) return json({ error: 'No response from AI' }, 502, cors);

  return json({ text }, 200, cors);
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin');
    const cors = corsHeaders(origin, env);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (!cors['Access-Control-Allow-Origin']) return json({ error: 'Origin not allowed' }, 403, cors);
    if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405, cors);

    let uid;
    try {
      uid = await authenticate(request, env);
    } catch {
      return json({ error: 'Please sign in again.' }, 401, cors);
    }

    const url = new URL(request.url);
    if (url.pathname.startsWith('/social/')) {
      // Code-guessing endpoints get the same per-user limiter as the AI
      // route; other social calls (awards, syncs) are ordinary app traffic.
      const codeEndpoint = ['group-join', 'resolve-friend', 'friend-request']
        .some((suffix) => url.pathname.endsWith(`/${suffix}`));
      if (codeEndpoint && rateLimited(uid)) {
        return json({ error: 'Too many attempts. Please wait a minute and try again.' }, 429, cors);
      }
      const raw = await request.text();
      if (raw.length > MAX_BODY_CHARS) return json({ error: 'Request too large' }, 413, cors);
      let body = {};
      if (raw) {
        try { body = JSON.parse(raw); } catch { return json({ error: 'Invalid JSON' }, 400, cors); }
      }
      try {
        const client = createFirestoreRestClient({ env });
        const handlers = createSocialHandlers(client);
        const result = await handlers.handleSocial(url.pathname, body, uid);
        return json(result.body, result.status, cors);
      } catch (error) {
        console.error('Social error', error?.message || 'unknown');
        return json({ error: 'Social service error', code: 'unavailable' }, 500, cors);
      }
    }

    if (url.pathname === '/api/billing/play/verify') {
      const raw = await request.text();
      if (raw.length > MAX_BODY_CHARS) return json({ error: 'Request too large' }, 413, cors);
      let body = {};
      if (raw) {
        try { body = JSON.parse(raw); } catch { return json({ error: 'Invalid JSON' }, 400, cors); }
      }
      try {
        const client = createFirestoreRestClient({ env });
        const result = await verifyPlaySubscription({
          uid,
          purchaseToken: String(body.purchaseToken || ''),
          productId: String(body.productId || ''),
          packageName: String(body.packageName || 'com.uttar.fitness'),
          env,
          firestore: client,
        });
        return json(result, 200, cors);
      } catch (error) {
        const msg = String(error?.message || '');
        const status = Number(error?.status) || (msg.includes('not configured') ? 503 : 400);
        console.error('Play billing verify error', msg || 'unknown');
        return json({ error: status >= 500 ? 'Billing verification unavailable' : (msg || 'Billing verification failed') }, status >= 500 ? 502 : 400, cors);
      }
    }

    if (url.pathname === '/api/billing/play/unbind') {
      try {
        const client = createFirestoreRestClient({ env });
        const result = await unbindPlayPurchases({ uid, firestore: client });
        return json(result, 200, cors);
      } catch (error) {
        console.error('Play billing unbind error', error?.message || 'unknown');
        return json({ error: 'Could not detach Google Play purchases' }, 502, cors);
      }
    }

    return handleGenerate(request, env, cors, uid);
  },

  async scheduled(event, env) {
    const client = createFirestoreRestClient({ env });
    const handlers = createSocialHandlers(client);
    const cron = String(event.cron || '').trim();
    try {
      if (cron === '5 0 * * 1') {
        await handlers.weeklyRollover();
      } else {
        await handlers.orphanSweep();
      }
    } catch (error) {
      console.error('Social scheduled error', error?.message || 'unknown');
    }
  },
};
