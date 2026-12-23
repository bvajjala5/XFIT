// Self-shot exercise demo videos (website first, then the Android app).
//
// Each entry names the exact file to drop in when the clip is recorded
// (see docs/EXERCISE_VIDEOS.md for filming specs + batches). `file` stays
// null until the clip exists, so the player keeps its current demo
// animation as fallback and videos slot in the moment files land —
// no code change needed here beyond filling `file`.
//
// Equipment tags use the canonical ids from equipment.js; [] means
// bodyweight-only (no equipment needed).

const bw = (slug, name) => ({ slug, name, equipment: [], file: null, fileAlt: null });
const eq = (slug, name, equipment) => ({ slug, name, equipment, file: null, fileAlt: null });

export const EXERCISE_VIDEOS = Object.freeze([
  // 25 bodyweight (no equipment)
  bw('standard-push-up', 'Standard Push-Up'),
  bw('wide-push-up', 'Wide Push-Up'),
  bw('diamond-push-up', 'Diamond Push-Up'),
  bw('pike-push-up', 'Pike Push-Up'),
  bw('archer-push-up', 'Archer Push-Up'),
  bw('pseudo-planche-push-up', 'Pseudo Planche Push-Up'),
  bw('scapular-push-up', 'Scapular Push-Up'),
  bw('bodyweight-squat', 'Bodyweight Squat'),
  bw('jump-squat', 'Jump Squat'),
  bw('reverse-lunge', 'Reverse Lunge'),
  bw('walking-lunge', 'Walking Lunge'),
  bw('side-lunge', 'Side Lunge'),
  bw('curtsy-lunge', 'Curtsy Lunge'),
  bw('single-leg-glute-bridge', 'Single-Leg Glute Bridge'),
  bw('glute-bridge', 'Glute Bridge'),
  bw('wall-sit', 'Wall Sit'),
  bw('standing-calf-raise', 'Standing Calf Raise'),
  bw('forearm-plank', 'Forearm Plank'),
  bw('side-plank', 'Side Plank'),
  bw('mountain-climbers', 'Mountain Climbers'),
  bw('dead-bug', 'Dead Bug'),
  bw('hollow-body-hold', 'Hollow Body Hold'),
  bw('bicycle-crunch', 'Bicycle Crunch'),
  bw('leg-raises', 'Leg Raises'),
  bw('burpee', 'Burpee'),
  // Barbell & plates
  eq('barbell-back-squat', 'Barbell Back Squat', ['barbell', 'power_rack']),
  eq('barbell-romanian-deadlift', 'Barbell Romanian Deadlift', ['barbell']),
  eq('barbell-bent-over-row', 'Barbell Bent-Over Row', ['barbell']),
  eq('barbell-overhead-press', 'Barbell Overhead Press', ['barbell', 'power_rack']),
  eq('barbell-hip-thrust', 'Barbell Hip Thrust', ['barbell', 'bench']),
  eq('barbell-bench-press', 'Barbell Bench Press', ['barbell', 'power_rack', 'bench']),
  // Pull-up bar & dip station
  eq('pull-up', 'Pull-Up', ['pull_up_bar']),
  eq('chin-up', 'Chin-Up', ['pull_up_bar']),
  eq('hanging-knee-raise', 'Hanging Knee Raise', ['pull_up_bar']),
  eq('hanging-leg-raise', 'Hanging Leg Raise', ['pull_up_bar']),
  eq('chest-dip', 'Chest Dip', ['dip_bars']),
  // Cable pulley system
  eq('cable-lat-pulldown', 'Cable Lat Pulldown', ['cable_pulley']),
  eq('cable-tricep-pushdown', 'Cable Tricep Pushdown', ['cable_pulley']),
  eq('cable-face-pull', 'Cable Face Pull', ['cable_pulley']),
  eq('cable-bicep-curl', 'Cable Bicep Curl', ['cable_pulley']),
  eq('cable-woodchopper', 'Cable Woodchopper', ['cable_pulley']),
  // Dumbbells
  eq('dumbbell-goblet-squat', 'Dumbbell Goblet Squat', ['dumbbells']),
  eq('dumbbell-lateral-raise', 'Dumbbell Lateral Raise', ['dumbbells']),
  eq('dumbbell-hammer-curl', 'Dumbbell Hammer Curl', ['dumbbells']),
  eq('dumbbell-single-arm-row', 'Dumbbell Single-Arm Row', ['dumbbells', 'bench']),
  eq('dumbbell-incline-press', 'Dumbbell Incline Press', ['dumbbells', 'bench']),
  eq('dumbbell-bulgarian-split-squat', 'Dumbbell Bulgarian Split Squat', ['dumbbells', 'bench']),
  // Plyo box & medicine ball
  eq('box-jump', 'Box Jump', ['plyo_box']),
  eq('step-up', 'Step-Up', ['plyo_box']),
  eq('medicine-ball-slam', 'Medicine Ball Slam', ['medicine_ball']),
]);

// Recorded clips are served from the website (public/videos), so one
// file set powers web + Android without bloating the APK.
const VIDEO_BASE = 'https://xfit-bpe.pages.dev/videos';
for (const entry of EXERCISE_VIDEOS) {
  if (entry.equipment.length === 0) entry.file = `${VIDEO_BASE}/${entry.slug}.webp`;
}
const ALT_SIDE_FILES = {
  'single-leg-glute-bridge': `${VIDEO_BASE}/single-leg-glute-bridge-b.webp`,
  'side-plank': `${VIDEO_BASE}/side-plank-b.webp`,
};
for (const entry of EXERCISE_VIDEOS) {
  if (ALT_SIDE_FILES[entry.slug]) entry.fileAlt = ALT_SIDE_FILES[entry.slug];
}
// Ballistic moves loop forward-only (crossfade seam baked into the
// file); everything else ping-pongs, which reads fine for cyclic reps.
for (const entry of EXERCISE_VIDEOS) {
  entry.loop = ['burpee', 'jump-squat', 'walking-lunge'].includes(entry.slug) ? 'forward' : 'pingpong';
}
// Landscape-shot clip (phone rotated during filming): the demo frame
// switches to a wide aspect so the whole body stays in shot.
for (const entry of EXERCISE_VIDEOS) {
  if (entry.slug === 'scapular-push-up') entry.wide = true;
}

function normalizeExerciseName(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const BY_NAME = new Map(
  EXERCISE_VIDEOS.map((entry) => [normalizeExerciseName(entry.name), entry]),
);
const BY_SLUG = new Map(EXERCISE_VIDEOS.map((entry) => [entry.slug, entry]));

/**
 * Registry entry for an exercise display name or slug, or null.
 * Matches on normalized name ("Barbell Romanian Deadlift (RDL)" also
 * resolves via the parenthetical alias below).
 */
export function videoEntryForExercise(name) {
  if (!name) return null;
  const bySlug = BY_SLUG.get(String(name).trim().toLowerCase());
  if (bySlug) return bySlug;
  const direct = BY_NAME.get(normalizeExerciseName(name));
  if (direct) return direct;
  const withoutParens = normalizeExerciseName(String(name).replace(/\(.*?\)/g, ' '));
  if (withoutParens === 'chest tricep dip') return BY_SLUG.get('chest-dip') || null;
  return BY_NAME.get(withoutParens) || null;
}
