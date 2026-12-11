// Health source definitions for XP-eligible data (step/activity based).
// The native v5 release wires Google Health (Health Connect) on Android and
// Apple Health (HealthKit) on iOS. 1.2.0 reads steps, distance, heart rate,
// sleep, blood oxygen and weight from Health Connect when the user grants each
// type. Manual logging still never earns leaderboard XP.

export const HEALTH_SOURCES = [
  {
    key: 'google',
    label: 'Google Health',
    service: 'Health Connect',
    platform: 'Android',
    description: 'Reads your daily steps, distance, heart rate, sleep, blood oxygen and weight from Google Health through Health Connect. Read-only, and only after you allow each type.',
  },
  {
    key: 'apple',
    label: 'Apple Health',
    service: 'HealthKit',
    platform: 'iOS',
    description: 'Reads your daily health data from Apple Health through HealthKit, once the iOS app ships.',
  },
];

export const HEALTH_CONNECT_PROMPT =
  'Connect Apple Health or Google Health to earn step-based XP and join the leaderboard.';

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
