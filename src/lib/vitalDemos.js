// Vital Animations exercise demos (480p package).
//
// Full 300-exercise catalog from the purchased Vital Animations 480p pack.
// Videos are served locally from /vital-demos/480 and posters from
// /vital-demos/posters. Metadata comes from src/data/vitalExercises.json
// (VA.json from the package) so names/targets/equipment stay accurate.

import VITAL_EXERCISES from '../data/vitalExercises.js';

export const VITAL_DEMO_QUALITY = '480';
const VIDEO_BASE = `/vital-demos/${VITAL_DEMO_QUALITY}`;
const POSTER_BASE = '/vital-demos/posters';

const EQUIPMENT_MAP = {
  'dumbbell': { ids: ['dumbbells'], label: 'Dumbbells' },
  'barbell': { ids: ['barbell'], label: 'Barbell' },
  'cable': { ids: ['cable_pulley'], label: 'Cable' },
  'leverage machine': { ids: ['cable_pulley'], label: 'Leverage machine' },
  'smith machine': { ids: ['barbell', 'power_rack'], label: 'Smith machine' },
  'body weight': { ids: [], label: 'Bodyweight' },
  'weighted': { ids: [], label: 'Weighted' },
  'kettlebell': { ids: ['dumbbells'], label: 'Kettlebell' },
  'sled machine': { ids: [], label: 'Sled machine' },
  'stability ball': { ids: [], label: 'Stability ball' },
  'band': { ids: [], label: 'Band' },
  'dumbbell (used as handles for deeper range)': { ids: ['dumbbells'], label: 'Dumbbells' },
};

function equipmentFor(raw) {
  const key = String(raw || '').trim().toLowerCase();
  return EQUIPMENT_MAP[key] || { ids: [], label: String(raw || 'Bodyweight') };
}

function slugify(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function titleCase(value) {
  return String(value || '').replace(/\b\w/g, (c) => c.toUpperCase());
}

const usedSlugs = new Set();
const uniqueSlug = (name, id) => {
  const base = slugify(name) || `exercise-${id}`;
  let slug = base;
  if (usedSlugs.has(slug)) slug = `${base}-${id}`;
  usedSlugs.add(slug);
  return slug;
};

const entry = (raw) => {
  const eq = equipmentFor(raw.equipment);
  const name = titleCase(String(raw.name || '').trim());
  return Object.freeze({
    id: raw.exerciseId,
    slug: uniqueSlug(name, raw.exerciseId),
    name,
    video: `${VIDEO_BASE}/${raw.exerciseId}.mp4`,
    poster: `${POSTER_BASE}/${raw.exerciseId}.jpg`,
    loop: 'forward',
    equipment: eq.ids,
    equipmentIds: eq.ids,
    equipmentLabel: eq.label,
    bodyPart: raw.bodyPart || '',
    target: raw.target || '',
    secondaryMuscles: Array.isArray(raw.secondaryMuscles) ? raw.secondaryMuscles : [],
    difficulty: raw.difficulty || 'beginner',
    category: raw.category || 'strength',
    description: Array.isArray(raw.description) ? raw.description : (raw.description ? [String(raw.description)] : []),
    instructions: Array.isArray(raw.instructions) ? raw.instructions : [],
  });
};

export const VITAL_DEMOS = Object.freeze(VITAL_EXERCISES.map(entry));

const normalize = (value) => String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const BY_ID = new Map();
const BY_NAME = new Map();
for (const demo of VITAL_DEMOS) {
  BY_ID.set(demo.id, demo);
  BY_NAME.set(normalize(demo.name), demo);
  BY_NAME.set(normalize(demo.slug), demo);
}

/** Match a Vital demo by exercise name, slug, or id. */
const TOKENS = (s) => normalize(s).split(' ').filter(Boolean);

function scoreMatch(query, candidateName) {
  const q = TOKENS(query);
  const c = TOKENS(candidateName);
  if (q.length === 0 || c.length === 0) return 0;
  const cSet = new Set(c);
  let hits = 0;
  for (const t of q) if (cSet.has(t)) hits++;
  const coverage = hits / q.length;   // how much of the query is explained
  const precision = hits / c.length;  // how much of the candidate is explained
  // Require strong overlap both ways to avoid mapping a specific exercise name
  // (e.g. "Scapular Push-Up") onto a different generic one ("Push-Up").
  const extra = (q.length - hits) + (c.length - hits);
  if (coverage === 1 && precision >= 0.34 && q.length >= 2) {
    return coverage * 10 + precision * 3 - extra * 0.25;
  }
  if (coverage < 0.8 || precision < 0.5) return 0;
  // Penalize leftover candidate/query tokens (extra modifiers matter).
  return coverage * 10 + precision * 3 - extra * 0.5;
}

function fuzzyMatch(nameOrSlug) {
  const raw = String(nameOrSlug || '').trim();
  if (!raw) return null;
  const norm = normalize(raw);
  if (!norm) return null;
  let best = null;
  let bestScore = 0;
  for (const entry of VITAL_DEMOS) {
    const n = normalize(entry.name);
    if (n === norm) return entry;
    const score = scoreMatch(raw, entry.name);
    if (score > bestScore) { best = entry; bestScore = score; }
  }
  return bestScore >= 8 ? best : null;
}

export function vitalDemoForExercise(nameOrSlug) {
  if (!nameOrSlug) return null;
  const raw = String(nameOrSlug).trim();
  if (!raw) return null;
  return BY_ID.get(raw) || BY_NAME.get(normalize(raw)) || fuzzyMatch(raw) || null;
}

export function getVitalDemoById(id) {
  if (!id) return null;
  return BY_ID.get(String(id).trim()) || null;
}
