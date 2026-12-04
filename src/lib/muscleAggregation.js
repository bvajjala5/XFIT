// Aggregate trained muscle groups from workout logs using the bundled
// exercise database. Never guess muscles from exercise names: an exercise that
// cannot be matched is counted as "Other".

import { createMatcher } from './exerciseLookup.js';

export const BODY_GROUPS = Object.freeze([
  'Chest', 'Back', 'Shoulders', 'Arms', 'Core', 'Legs', 'Glutes', 'Other',
]);

const DB_TO_GROUP = Object.freeze({
  chest: 'Chest',
  lats: 'Back',
  'middle back': 'Back',
  'lower back': 'Back',
  traps: 'Back',
  shoulders: 'Shoulders',
  biceps: 'Arms',
  triceps: 'Arms',
  forearms: 'Arms',
  abdominals: 'Core',
  quadriceps: 'Legs',
  hamstrings: 'Legs',
  calves: 'Legs',
  adductors: 'Legs',
  abductors: 'Legs',
  glutes: 'Glutes',
  neck: 'Other',
});

function groupFor(muscle) {
  return DB_TO_GROUP[String(muscle || '').toLowerCase()] || 'Other';
}

/**
 * @param {Array} logs normalized workout logs with `sets[].exercise`
 * @param {object|null} exerciseData contents of exerciseIndex.json
 */
export function aggregateMuscles(logs = [], exerciseData = null) {
  const counts = Object.fromEntries(BODY_GROUPS.map((group) => [group, 0]));
  const primary = new Map();
  const secondary = new Map();
  const list = Array.isArray(logs) ? logs : [];
  const matcher = exerciseData ? createMatcher(exerciseData, '') : null;

  list.forEach((log) => {
    const names = (Array.isArray(log?.sets) ? log.sets : [])
      .map((set) => set?.exercise)
      .filter((name) => typeof name === 'string' && name.trim());
    if (!names.length) return;

    const seen = new Set();
    names.forEach((name) => {
      const match = matcher ? matcher.find(name) : null;
      if (!match) {
        seen.add('Other');
        return;
      }
      match.primary.forEach((muscle) => {
        const group = groupFor(muscle);
        seen.add(group);
        if (group !== 'Other') primary.set(muscle, (primary.get(muscle) || 0) + 1);
      });
      match.secondary.forEach((muscle) => {
        const group = groupFor(muscle);
        seen.add(group);
        if (group !== 'Other') secondary.set(muscle, (secondary.get(muscle) || 0) + 1);
      });
    });
    seen.forEach((group) => { counts[group] += 1; });
  });

  return {
    sessions: list.length,
    groups: BODY_GROUPS
      .map((label) => ({ label, count: counts[label] }))
      .filter((row) => row.count > 0),
    primaryDb: [...primary.keys()],
    secondaryDb: [...secondary.keys()].filter((muscle) => !primary.has(muscle)),
    unmatched: counts.Other,
  };
}
