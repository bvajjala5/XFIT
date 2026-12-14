// Health source definitions for XP-eligible data (step/activity based).
// Google Health (Health Connect) is wired in the Android app; in the web
// app Apple Health is preference-only (no HealthKit sync). Health Connect
// reads steps, distance, heart rate, sleep, blood oxygen and weight when
// the user grants each type. Manual logging still never earns leaderboard XP.

export const HEALTH_SOURCES = [
  {
    key: 'google',
    label: 'Google Health',
    service: 'Health Connect',
    platform: 'Android',
    description: 'In the Android app: reads your daily steps, distance, heart rate, sleep, blood oxygen and weight from Google Health through Health Connect. Read-only, and only after you allow each type.',
  },
  {
    key: 'apple',
    label: 'Apple Health',
    service: 'HealthKit',
    platform: 'iOS',
    description: 'Not available in the web app. Selecting Apple Health only saves your preference — no data is read through HealthKit here.',
  },
];

export const HEALTH_CONNECT_PROMPT =
  'In the Android app, connect Google Health (Health Connect) to earn step-based XP and join the leaderboard. Apple Health is not available in the web app — selecting it only saves your preference.';

export const HEALTH_SOURCES_KEY = 'xfit_health_sources';
export const HEALTH_PROMPT_DISMISSED_KEY = 'xfit_health_connect_prompt_dismissed';

export function normalizeHealthSources(value) {
  const allowed = new Set(HEALTH_SOURCES.map((source) => source.key));
  const list = Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : [];
  return [...new Set(list.map((item) => String(item || '').trim().toLowerCase()).filter((key) => allowed.has(key)))];
}

export function readHealthSources(storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  if (!storage) return [];
  try {
    return normalizeHealthSources(JSON.parse(storage.getItem(HEALTH_SOURCES_KEY) || '[]'));
  } catch {
    return [];
  }
}

export function writeHealthSources(sources, storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  const normalized = normalizeHealthSources(sources);
  if (storage) {
    try { storage.setItem(HEALTH_SOURCES_KEY, JSON.stringify(normalized)); } catch { /* ignore */ }
  }
  return normalized;
}

export function getHealthSource(key) {
  return HEALTH_SOURCES.find((source) => source.key === key) || null;
}

export function getHealthSourceLabel(key) {
  const source = getHealthSource(key);
  return source ? `${source.label} · ${source.service}` : key;
}
