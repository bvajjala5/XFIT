// Pure validation for optional AI food-photo parsing. No network, no DOM, no
// Firebase, so it can be unit tested directly. The model only supplies food
// names and rough gram amounts; every nutrition value still comes from the
// bundled local food database, and the user reviews the preview before logging.

import { defaultGrams } from './foodSearch.js';

export const MAX_PHOTO_ITEMS = 8;
const MAX_ITEM_CHARS = 60;
const MIN_GRAMS = 5;
const MAX_GRAMS = 2000;
const MAX_TOTAL_GRAMS = 3000;

function cleanText(value) {
  return String(value || '').replace(/\s+/g, ' ').trim().slice(0, MAX_ITEM_CHARS);
}

function clampGrams(value, fallback) {
  const number = Math.round(Number(value));
  if (!Number.isFinite(number) || number < 1) return fallback;
  return Math.min(MAX_GRAMS, Math.max(MIN_GRAMS, number));
}

/**
 * Map a model reply onto local foods.
 * Returns `{ title, items, unmatched }` or null when nothing can be verified.
 * Unmatched names are kept so the app can tell the user what to search for
 * instead of silently dropping part of their plate.
 */
export function normalizeFoodPhotoParse(parsed, engine) {
  const raw = Array.isArray(parsed) ? parsed : parsed?.items || parsed?.foods;
  if (!engine?.top || !Array.isArray(raw) || raw.length === 0) return null;

  const matched = new Map();
  const unmatched = [];

  for (const candidate of raw.slice(0, MAX_PHOTO_ITEMS)) {
    const text = cleanText(candidate?.text ?? candidate?.food ?? candidate?.name);
    if (!text) continue;
    const food = engine.top(text);
    if (!food) {
      if (!unmatched.includes(text)) unmatched.push(text);
      continue;
    }
    const grams = clampGrams(candidate?.grams, defaultGrams(food));
    const existing = matched.get(food.id);
    if (existing) {
      existing.grams = Math.min(MAX_TOTAL_GRAMS, existing.grams + grams);
    } else {
      matched.set(food.id, { food, grams });
    }
  }

  const items = [...matched.values()];
  if (items.length === 0) return null;

  return {
    title: items.map(({ food }) => String(food.label || food.name || '').replace(/,.*$/, '')).join(' + '),
    items,
    unmatched,
  };
}
