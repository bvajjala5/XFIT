// ExerciseDB V1 (free, no key). Used as an optional tap-to-preview enhancement.
// Constraints:
// - 180p GIFs: callers must render in a small container (no full-screen stretch).
// - Weekly URL rotation (Mon 00:00 UTC): NEVER persist gifUrl/media long-term and
//   never self-host on the free tier. Cache only metadata in-memory and expire
//   before the next rotation.
// - External dependency: short timeout + graceful failure so local demos still work.
const BASE = 'https://oss.exercisedb.dev/api/v1';
const FETCH_TIMEOUT_MS = 8000;

function msUntilNextUtcMonday() {
  const now = new Date();
  const day = now.getUTCDay(); // 0 Sun ... 1 Mon
  const daysUntilMon = (8 - day) % 7 || 7; // next Monday, never today
  const next = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + daysUntilMon,
    0, 5, 0, 0, // 5 min buffer after rotation
  );
  return Math.max(60_000, next - now.getTime());
}

export function exerciseDbStaleTime() {
  // Cache metadata briefly, but never across the weekly URL rotation.
  return Math.min(30 * 60 * 1000, msUntilNextUtcMonday());
}

async function fetchJson(path, { signal } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(new Error('timeout')), FETCH_TIMEOUT_MS);
  const onAbort = () => ctrl.abort(signal?.reason);
  if (signal) {
    if (signal.aborted) ctrl.abort(signal.reason);
    else signal.addEventListener('abort', onAbort, { once: true });
  }
  try {
    const res = await fetch(`${BASE}${path}`, {
      signal: ctrl.signal,
      headers: { accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`ExerciseDB ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener?.('abort', onAbort);
  }
}

export function mapExerciseDbItem(item = {}) {
  const name = String(item.name || '').trim();
  if (!name) return null;
  return {
    id: String(item.exerciseId || item.id || name),
    source: 'exercisedb',
    name,
    // Ephemeral on free tier (rotates weekly). Display only; do not persist.
    gifUrl: typeof item.gifUrl === 'string' ? item.gifUrl : '',
    targetMuscles: Array.isArray(item.targetMuscles) ? item.targetMuscles.filter(Boolean) : [],
    secondaryMuscles: Array.isArray(item.secondaryMuscles) ? item.secondaryMuscles.filter(Boolean) : [],
    bodyParts: Array.isArray(item.bodyParts) ? item.bodyParts.filter(Boolean) : [],
    equipments: Array.isArray(item.equipments) ? item.equipments.filter(Boolean) : [],
    instructions: Array.isArray(item.instructions) ? item.instructions.filter(Boolean) : [],
  };
}

function toList(payload) {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.data)) return payload.data;
  if (Array.isArray(payload?.exercises)) return payload.exercises;
  if (Array.isArray(payload?.results)) return payload.results;
  return [];
}

export function mapExerciseDbList(payload) {
  return toList(payload).map(mapExerciseDbItem).filter(Boolean);
}

function normName(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function scoreNameMatch(query, candidate) {
  const q = normName(query);
  const c = normName(candidate);
  if (!q || !c) return 0;
  if (q === c) return 100;
  if (c.includes(q) || q.includes(c)) return 80;
  const qTokens = q.split(' ').filter(Boolean);
  const cTokens = new Set(c.split(' ').filter(Boolean));
  const hit = qTokens.filter((t) => cTokens.has(t)).length;
  if (!hit) return 0;
  return (hit / qTokens.length) * 60;
}

// Try a few common V1 query shapes defensively.
async function searchOnce(name, { signal } = {}) {
  const q = String(name || '').trim();
  if (!q) return [];
  const attempts = [
    `/exercises?search=${encodeURIComponent(q)}&limit=10`,
    `/exercises/search?q=${encodeURIComponent(q)}&limit=10`,
    `/exercises?name=${encodeURIComponent(q)}&limit=10`,
    `/exercises?limit=100&search=${encodeURIComponent(q)}`,
  ];
  for (const path of attempts) {
    try {
      const data = await fetchJson(path, { signal });
      const list = mapExerciseDbList(data);
      if (list.length) return list;
    } catch {
      // try next shape
    }
  }
  return [];
}

export async function findBestExerciseDbMatch(name, { signal, minScore = 55 } = {}) {
  const list = await searchOnce(name, { signal });
  let best = null;
  let bestScore = 0;
  for (const item of list) {
    const score = scoreNameMatch(name, item.name);
    if (score > bestScore) {
      best = item;
      bestScore = score;
    }
  }
  if (!best || bestScore < minScore || !best.gifUrl) return null;
  return { ...best, matchScore: bestScore };
}
