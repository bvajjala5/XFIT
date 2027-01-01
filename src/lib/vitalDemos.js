// Vital Animations exercise demos (480p package).
//
// Full exercise catalog from the purchased Vital Animations 480p pack.
// Videos/posters are served locally on web and from the hosted site on native
// apps (to keep the mobile bundle small). Metadata comes from
// src/data/vitalExercises.js (merged from VA.json package metadata).

import { Capacitor } from '@capacitor/core';
import VITAL_EXERCISES from '../data/vitalExercises.js';
import { equipmentLabel } from './equipment.js';

export const VITAL_DEMO_QUALITY = '480';
const REMOTE_DEMO_ORIGIN = 'https://uttarfitness.pages.dev';
const isNative = (() => { try { return Capacitor.isNativePlatform(); } catch { return false; } })();
const DEMO_ORIGIN = isNative ? REMOTE_DEMO_ORIGIN : '';
const VIDEO_BASE = `${DEMO_ORIGIN}/vital-demos/${VITAL_DEMO_QUALITY}`;
const POSTER_BASE = `${DEMO_ORIGIN}/vital-demos/posters`;

const EQUIPMENT_MAP = {
  'dumbbell': { ids: ['dumbbells'], label: 'Dumbbells' },
  'barbell': { ids: ['barbell'], label: 'Barbell' },
  'cable': { ids: ['cable_pulley'], label: 'Cable machine' },
  'leverage machine': { ids: ['leverage_machine'], label: 'Leverage machine' },
  'smith machine': { ids: ['smith_machine'], label: 'Smith machine' },
  'body weight': { ids: [], label: 'Bodyweight' },
  // "Weighted" pack entries use plates/dumbbells for load.
  'weighted': { ids: ['dumbbells'], label: 'Weighted (plates/dumbbells)' },
  'kettlebell': { ids: ['kettlebell'], label: 'Kettlebell' },
  'sled machine': { ids: ['sled_machine'], label: 'Sled / Leg Press Machine' },
  'stability ball': { ids: ['stability_ball'], label: 'Stability Ball' },
  'band': { ids: ['band'], label: 'Resistance Band' },
  'resistance band': { ids: ['band'], label: 'Resistance Band' },
  'dumbbell (used as handles for deeper range)': { ids: ['dumbbells'], label: 'Dumbbells' },
  'ez barbell': { ids: ['ez_barbell'], label: 'EZ Barbell' },
  'weight plate': { ids: ['weight_plate'], label: 'Weight Plate' },
  'foam roller': { ids: ['foam_roller'], label: 'Foam Roller' },
  'suspension trainer': { ids: ['suspension_trainer'], label: 'Suspension Trainer' },
  'treadmill': { ids: ['treadmill'], label: 'Treadmill' },
  'stationary bike': { ids: ['stationary_bike'], label: 'Stationary Bike' },
  'elliptical machine': { ids: ['elliptical'], label: 'Elliptical Machine' },
  // Generic machine entries (non-leverage) still require a gym machine.
  'machine': { ids: ['leverage_machine'], label: 'Machine' },
  'cardio machine': { ids: [], label: 'Cardio Machine' },
};

function equipmentFor(raw) {
  const key = String(raw || '').trim().toLowerCase();
  return EQUIPMENT_MAP[key] || { ids: [], label: String(raw || 'Bodyweight') };
}

// The raw pack metadata tags some exercises only by the weight moved (e.g.
// "Pull-Up" is "body weight"), so add the obvious station when the name says
// it. These ids are additive requirements on top of the pack's equipment id.
function extraEquipmentForName(name = '') {
  const text = String(name || '');
  const ids = new Set();
  if (/\b(?:pull[\s-]?ups?|chin[\s-]?ups?)\b/i.test(text)) ids.add('pull_up_bar');
  if (/\bexercise ball\b/i.test(text)) ids.add('stability_ball');
  if (/\b(?:parallel[\s-]?bar dip|chest dip|triceps dip|impossible dips?)\b/i.test(text)) ids.add('dip_bars');
  if (/\bcaptain'?s chair\b/i.test(text)) ids.add('captain_chair');
  if (/\btreadmill\b/i.test(text)) ids.add('treadmill');
  if (!/\bbench dip on floor\b/i.test(text) && (/\bbench\b/i.test(text) || /\bdecline sit[\s-]?ups?\b/i.test(text))) {
    ids.add('bench');
  }
  return [...ids];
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
  const extra = extraEquipmentForName(name);
  const equipmentIds = [...new Set([...eq.ids, ...extra])];
  const label = extra.length ? equipmentIds.map((id) => equipmentLabel(id)).join(' · ') : eq.label;
  return Object.freeze({
    id: raw.exerciseId,
    slug: uniqueSlug(name, raw.exerciseId),
    name,
    video: `${VIDEO_BASE}/${raw.exerciseId}.mp4`,
    poster: `${POSTER_BASE}/${raw.exerciseId}.jpg`,
    loop: 'forward',
    equipment: equipmentIds,
    equipmentIds,
    equipmentLabel: label,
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
function stemToken(token) {
  if (token.length > 3 && token.endsWith('ies')) return `${token.slice(0, -3)}y`;
  if (token.length > 4 && /(?:ches|shes|xes|zes|sses)$/.test(token)) return token.slice(0, -2);
  if (token.length > 3 && token.endsWith('s') && !token.endsWith('ss')) return token.slice(0, -1);
  return token;
}

const TOKENS = (s) => normalize(s).split(' ').filter(Boolean).map(stemToken);

function scoreMatch(query, candidateName) {
  const q = TOKENS(query);
  const c = TOKENS(candidateName);
  if (q.length === 0 || c.length === 0) return 0;
  const cSet = new Set(c);
  const qSet = new Set(q);
  let hits = 0;
  for (const t of qSet) if (cSet.has(t)) hits++;
  const coverage = hits / qSet.size;   // how much of the query is explained
  const precision = hits / cSet.size;  // how much of the candidate is explained
  // Require strong overlap both ways to avoid mapping a specific exercise name
  // (e.g. "Scapular Push-Up") onto a different generic one ("Push-Up").
  const extra = (qSet.size - hits) + (cSet.size - hits);
  if (coverage === 1 && precision >= 0.34 && qSet.size >= 2) {
    return coverage * 10 + precision * 3 - extra * 0.25;
  }
  if (coverage < 0.8 || precision < 0.5) return 0;
  // Penalize leftover candidate/query tokens (extra modifiers matter).
  return coverage * 10 + precision * 3 - extra * 0.5;
}

const ALIASES = [
  [/\brdl\b/gi, 'romanian deadlift'],
  [/\bdb\b/gi, 'dumbbell'],
  [/\bbb\b/gi, 'barbell'],
  [/\bsingle[\s-]*arm\b/gi, 'one arm'],
  [/\bflyes\b/gi, 'fly'],
  [/\bwalking lunges?\b/gi, 'forward lunge'],
  [/\bbulgarian split squats?\b/gi, 'dumbbell single leg split squat'],
  [/\btriceps? pushdowns?\b/gi, 'cable pushdown'],
  [/\bhip thrusts?\b/gi, 'glute bridge with feet on bench'],
  [/\bgood mornings?\b/gi, 'romanian deadlift'],
  [/\bdead bug\b/gi, 'lying knee raise'],
  [/\bhollow body holds?\b/gi, 'lying knee raise'],
  [/\b(?:flutter|scissor) kicks?\b/gi, 'prone alternating leg raise'],
  [/\bhigh knees\b/gi, 'standing high knee march'],
  [/\bjogging\b|\bjog\b/gi, 'treadmill running'],
  [/\bmarch(?:ing)?(?: in place)?\b/gi, 'standing high knee march'],
  [/\bdumbbell rear lunge\b/gi, 'dumbbell reverse lunge'],
  [/\bbarbell full squat\b/gi, 'barbell back squat'],
  [/\bdumbbell single leg split squat\b/gi, 'dumbbell bulgarian split squat'],
  [/\bfeet[- ]elevated glute bridge\b/gi, 'glute bridge'],
  [/\bkneeling cable rear delt row with rope\b/gi, 'half-kneeling cable rope face pull'],
  [/\bbarbell straight leg deadlift\b/gi, 'barbell romanian deadlift'],
  [/\blying oblique crunch\b/gi, 'standing oblique crunch'],
  [/\blying reverse crunch\b/gi, 'reverse crunch'],
  [/\bbarbell one arm bent over row\b/gi, 'bent-over barbell row'],
  [/\bdumbbell standing overhead press\b/gi, 'standing dumbbell shoulder press'],
  [/\bstanding lateral neck stretch\b/gi, 'standing side neck stretch'],
  [/\brear deltoid stretch\b/gi, 'standing cross-body shoulder stretch'],
  [/\bkneeling quadriceps stretch\b/gi, 'quadruped quad stretch'],
  [/\blying leg raise on bench\b/gi, 'flat bench lying leg raise'],
  [/\blever leg extension\b/gi, 'seated machine leg extension'],
  [/\blever lying leg curl\b/gi, 'machine lying leg curl'],
  [/\blever chest press\b/gi, 'seated machine chest press'],
  [/\b(?<!dip station )\btriceps? dips?\b/gi, 'dip station tricep dip'],
  [/\bwarm[\s-]?ups?\b/gi, 'standing march with overhead reach'],
  [/\barm circles?\b/gi, 'standing chest opener stretch'],
  [/\bcat[\s-]?cow\b/gi, 'quadruped cat stretch'],
  [/\bleg swings?\b/gi, 'forward lunge'],
  [/\bbox jumps?\b/gi, 'jump squat'],
  [/\bjumping jacks?\b/gi, 'jumping jacks'],
  [/\bburpees?\b/gi, 'half burpee'],
  [/\bmountain climbers?\b/gi, 'mountain climber'],
  [/\bsupported deep squat\b/gi, 'bodyweight squat'],
  [/\bwall sits?\b/gi, 'wall sit hold'],
  [/\bstep[\s-]?ups?\b/gi, 'forward lunge'],
  [/\bv[\s-]?ups?\b/gi, 'sit up'],
  [/\bside plank(?: hold)?\b/gi, 'side plank hold with hand on hip'],
  [/\b(?<!side\s)(?<!forearm\s)\bplanks?\b/gi, 'forearm plank hold'],
  [/\bclose[\s-]*grip push[\s-]*up on knees\b/gi, 'kneeling close grip tricep push up'],
  [/\bpush[\s-]*ups? on knees\b/gi, 'kneeling push up'],
  [/\bkneeling push[\s-]*ups?\b/gi, 'kneeling push up'],
  [/\bpush[\s-]*ups?\b/gi, 'push up'],
  [/\bdecline push[\s-]*ups?\b/gi, 'push up'],
  [/\bpull[\s-]*ups?\b/gi, 'pull up'],
  [/\bsit[\s-]*ups?\b/gi, 'sit up'],
];

function aliasName(name) {
  let out = String(name || '');
  for (const [pat, rep] of ALIASES) out = out.replace(pat, rep);
  return out;
}

function fuzzyMatch(nameOrSlug) {
  const raw = String(nameOrSlug || '').trim();
  if (!raw) return null;
  const aliased = aliasName(raw);
  const norm = normalize(aliased);
  if (!norm) return null;
  let best = null;
  let bestScore = 0;
  for (const entry of VITAL_DEMOS) {
    const n = normalize(entry.name);
    if (n === norm) return entry;
    const score = Math.max(scoreMatch(aliased, entry.name), scoreMatch(raw, entry.name));
    if (score > bestScore) { best = entry; bestScore = score; }
  }
  // second pass: if query names a movement that exists only with a different
  // equipment prefix (e.g. "Barbell Romanian Deadlift"), prefer same movement.
  if (!best || bestScore < 8) {
    const q = TOKENS(aliased);
    const movement = q.filter((t) => !['barbell','dumbbell','cable','lever','smith','machine','weighted','assisted','band','kettlebell'].includes(t));
    if (movement.length >= 2) {
      let mBest = null; let mScore = 0;
      for (const entry of VITAL_DEMOS) {
        const c = TOKENS(entry.name);
        const cSet = new Set(c);
        const hits = movement.filter((t)=>cSet.has(t)).length;
        const coverage = hits / movement.length;
        const precision = hits / c.length;
        if (coverage === 1 && precision >= 0.25) {
          const score = coverage * 10 + precision * 2 - (c.length - hits) * 0.2;
          if (score > mScore) { mBest = entry; mScore = score; }
        }
      }
      if (mBest && mScore > bestScore) { best = mBest; bestScore = mScore; }
    }
  }
  return bestScore >= 7 ? best : null;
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
