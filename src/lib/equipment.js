// The equipment a user says they have (onboarding + Profile), shared by
// scoring (workoutRecommendation.js) and every label lookup. IDs `bands`,
// `kettlebell`, `mat` and `pullup_bar` are the pre-1.6.10 taxonomy still
// sitting in stored profiles — LEGACY maps keep those readable and
// scorable instead of silently breaking.
export const EQUIPMENT_OPTIONS = Object.freeze([
  { id: 'none', label: 'Bodyweight / None' },
  { id: 'power_rack', label: 'Power Rack / Squat Rack' },
  { id: 'pull_up_bar', label: 'Pull-Up Bar' },
  { id: 'dip_bars', label: 'Dip Station / Bars' },
  { id: 'cable_pulley', label: 'Cable Pulley System' },
  { id: 'barbell', label: 'Barbell & Weight Plates' },
  { id: 'bench', label: 'Weight Bench' },
  { id: 'dumbbells', label: 'Dumbbells' },
  { id: 'plyo_box', label: 'Plyo Box' },
  { id: 'medicine_ball', label: 'Medicine Ball / Slam Ball' },
]);

const CANONICAL_IDS = new Set(EQUIPMENT_OPTIONS.map((option) => option.id));

// Old stored ids → current ids. bands/mat have no equivalent in the new
// taxonomy (bodyweight covers those movements) and drop out;
// kettlebell work substitutes with dumbbells.
const LEGACY_ID_MAP = Object.freeze({
  pullup_bar: 'pull_up_bar',
  kettlebell: 'dumbbells',
});

const LEGACY_LABELS = Object.freeze({
  pullup_bar: 'Pull-Up Bar',
  bands: 'Resistance bands',
  kettlebell: 'Kettlebell',
  mat: 'Yoga mat',
  // Requirement-only ids from the bundled demo pack. They are not part of the
  // 10-item equipment checklist, so a user cannot own them in the app — that is
  // intentional, because no matching option exists to select yet.
  band: 'Resistance Bands',
  sled_machine: 'Sled / Leg Press Machine',
  stability_ball: 'Stability Ball',
  captain_chair: "Captain's Chair",
  treadmill: 'Treadmill',
});

/** Display label for a canonical or legacy equipment id. */
export function equipmentLabel(id) {
  const canonical = EQUIPMENT_OPTIONS.find((option) => option.id === id);
  if (canonical) return canonical.label;
  return LEGACY_LABELS[id] || String(id || '').replace(/_/g, ' ');
}

/** Map stored equipment ids onto the current taxonomy (deduped, ordered). */
export function normalizeEquipmentIds(ids = []) {
  const out = [];
  for (const raw of ids || []) {
    const mapped = LEGACY_ID_MAP[raw] || raw;
    if (!CANONICAL_IDS.has(mapped)) continue;
    if (!out.includes(mapped)) out.push(mapped);
  }
  return out;
}
