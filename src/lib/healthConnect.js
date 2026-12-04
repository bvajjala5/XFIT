// Health source definitions for XP-eligible data (step/activity based).
// The native v5 release wires Google Health (Health Connect) on Android and
// Apple Health (HealthKit) on iOS. Cross-source bridging — for example Apple
// Health flowing into Google Health on Android — is planned for later. Manual
// logging still never earns leaderboard XP.

export const HEALTH_SOURCES = [
  {
    key: 'google',
    label: 'Google Health',
    service: 'Health Connect',
    platform: 'Android',
    description: 'Reads steps, sleep, workouts and activity from Google Health through Health Connect.',
  },
  {
    key: 'apple',
    label: 'Apple Health',
    service: 'HealthKit',
    platform: 'iOS',
    description: 'Reads steps, sleep, workouts and activity from Apple Health through HealthKit.',
  },
];

export const HEALTH_CONNECT_PROMPT =
  'Connect Apple Health or Google Health to earn step-based XP and join the leaderboard.';

export function getHealthSource(key) {
  return HEALTH_SOURCES.find((source) => source.key === key) || null;
}

export function getHealthSourceLabel(key) {
  const source = getHealthSource(key);
  return source ? `${source.label} · ${source.service}` : key;
}
