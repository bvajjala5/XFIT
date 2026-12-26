// Adapts the built-in training splits to the person's onboarding/Profile
// answers. The same exercise names, equipment labels and change notices feed
// the Plan page preview and the saved split workout opened in the player.

import { TEMPLATES } from '../data/splits.js';
import {
  applyProfileToExercises,
  equipmentListLabel,
  profileEquipmentKey,
  workoutEquipmentStatus,
  workoutRequirementIds,
} from './workoutPersonalization.js';

/** Build one split template using only exercises the person can do. */
export function buildTemplateForProfile(key, profile = {}) {
  const template = TEMPLATES[key];
  if (!template) return null;
  const { exercises, changes, removed, notice } = applyProfileToExercises(template.exercises, profile);
  const requiredIds = workoutRequirementIds({ exercises });
  return {
    ...template,
    exercises,
    changes,
    removed,
    notice,
    requiredIds,
    equipment: equipmentListLabel(requiredIds),
    status: workoutEquipmentStatus({ exercises }, profile),
  };
}

/** Every split template, personalized and keyed like TEMPLATES. */
export function buildTemplatesForProfile(profile = {}) {
  const out = {};
  for (const key of Object.keys(TEMPLATES)) {
    out[key] = buildTemplateForProfile(key, profile);
  }
  return out;
}

/**
 * Saved split copies are keyed by equipment answers so changing equipment
 * creates a fresh copy instead of silently reusing the old gear-heavy one.
 * An unknown profile keeps the original id for compatibility.
 */
export function templateDocId(key, profile = {}) {
  const template = TEMPLATES[key];
  if (!template) return key;
  const signature = profileEquipmentKey(profile);
  if (signature === 'any') return template.id;
  return `${template.id}-${signature}`;
}
