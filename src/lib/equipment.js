// The equipment a user says they have (onboarding + Profile), shared by
// scoring (workoutRecommendation.js) and every label lookup. Options reflect
// the equipment types shown in the bundled Vital Animations exercise pack.
// Legacy ids from older app versions are normalized so stored profiles remain
// readable and scorable instead of silently breaking.
export const EQUIPMENT_OPTIONS = Object.freeze([
  { id: 'none', label: 'Bodyweight / None' },
  { id: 'dumbbells', label: 'Dumbbells' },
  { id: 'barbell', label: 'Barbell & Weight Plates' },
  { id: 'bench', label: 'Bench' },
  { id: 'pull_up_bar', label: 'Pull-Up Bar' },
  { id: 'dip_bars', label: 'Dip Bars / Parallel Bars' },
  { id: 'cable_pulley', label: 'Cable Machine' },
  { id: 'leverage_machine', label: 'Leverage Machine' },
  { id: 'smith_machine', label: 'Smith Machine' },
  { id: 'kettlebell', label: 'Kettlebell' },
  { id: 'band', label: 'Resistance Band' },
  { id: 'stability_ball', label: 'Stability Ball' },
  { id: 'sled_machine', label: 'Sled / Leg Press Machine' },
  { id: 'ez_barbell', label: 'EZ Barbell' },
  { id: 'weight_plate', label: 'Weight Plate' },
  { id: 'foam_roller', label: 'Foam Roller' },
  { id: 'suspension_trainer', label: 'Suspension Trainer' },
  { id: 'treadmill', label: 'Treadmill' },
  { id: 'stationary_bike', label: 'Stationary Bike' },
  { id: 'elliptical', label: 'Elliptical Machine' },
]);

const CANONICAL_IDS = new Set(EQUIPMENT_OPTIONS.map((option) => option.id));

// Old stored ids → current ids. `power_rack` folded into barbell/smith era;
// plyo box / medicine ball are not in the Vital pack but keep labels readable.
// `bands`/`mat` have no equivalent (bodyweight covers those movements) and drop.
const LEGACY_ID_MAP = Object.freeze({
  pullup_bar: 'pull_up_bar',
  bands: 'band',
  power_rack: 'barbell',
  plyo_box: 'bench',
  medicine_ball: 'dumbbells',
});

const LEGACY_LABELS = Object.freeze({
  pullup_bar: 'Pull-Up Bar',
  bands: 'Resistance Band',
  mat: 'Yoga mat',
  power_rack: 'Power Rack / Squat Rack',
  plyo_box: 'Plyo Box',
  medicine_ball: 'Medicine Ball / Slam Ball',
  // Requirement-only ids inferred from exercise names (not in the checklist).
  captain_chair: "Captain's Chair",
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
