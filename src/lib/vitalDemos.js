// Vital Animations free-pack exercise demos (480p).
//
// The nine clips are bundled from Vital's free sample pack and served locally
// from /vital-demos/480, so the website, exercise search and the workout player
// all share the same lightweight demo source. Names match Sample.json exactly
// (normalised for lookup) so a workout exercise, search card and ExerciseDemo
// all resolve to the same clip.
//
// `equipmentIds` use the 10-item garage taxonomy in equipment.js. Leverage
// machines have no dedicated bucket there, so they use the closest gym-machine
// id (cable_pulley) to keep equipment-based recommendations honest; the
// `equipmentLabel` keeps the human-readable label accurate.

export const VITAL_DEMO_QUALITY = '480';
const VIDEO_BASE = `/vital-demos/${VITAL_DEMO_QUALITY}`;
const POSTER_BASE = '/vital-demos/posters';

const entry = (id, slug, name, data) => Object.freeze({
  id,
  slug,
  name,
  video: `${VIDEO_BASE}/${id}.mp4`,
  poster: `${POSTER_BASE}/${id}.webp`,
  loop: 'forward',
  ...data,
});

export const VITAL_DEMOS = Object.freeze([
  entry('0028', 'lever-lying-leg-curl', 'Lever Lying Leg Curl', {
    equipmentLabel: 'Leverage machine',
    equipmentIds: ['cable_pulley'],
    bodyPart: 'upper legs',
    target: 'hamstrings',
    secondaryMuscles: ['glutes', 'calves'],
    difficulty: 'beginner',
    category: 'strength',
  }),
  entry('0036', 'dumbbell-biceps-curl', 'Dumbbell Biceps Curl', {
    equipmentLabel: 'Dumbbells',
    equipmentIds: ['dumbbells'],
    bodyPart: 'upper arms',
    target: 'biceps',
    secondaryMuscles: ['forearms'],
    difficulty: 'beginner',
    category: 'strength',
  }),
  entry('0085', 'barbell-clean-grip-front-squat', 'Barbell Clean-Grip Front Squat', {
    equipmentLabel: 'Barbell',
    equipmentIds: ['barbell'],
    bodyPart: 'upper legs',
    target: 'glutes',
    secondaryMuscles: ['quads', 'abs'],
    difficulty: 'intermediate',
    category: 'strength',
  }),
  entry('0151', 'lever-chest-press', 'Lever Chest Press', {
    equipmentLabel: 'Leverage machine',
    equipmentIds: ['cable_pulley'],
    bodyPart: 'chest',
    target: 'pectorals',
    secondaryMuscles: ['triceps', 'delts'],
    difficulty: 'beginner',
    category: 'strength',
  }),
  entry('0154', 'dumbbell-incline-one-arm-lateral-raise', 'Dumbbell Incline One Arm Lateral Raise', {
    equipmentLabel: 'Dumbbells · Incline bench',
    equipmentIds: ['dumbbells', 'bench'],
    bodyPart: 'shoulders',
    target: 'delts',
    secondaryMuscles: ['traps', 'upper back'],
    difficulty: 'intermediate',
    category: 'strength',
  }),
  entry('0168', 'lever-leg-extension', 'Lever Leg Extension', {
    equipmentLabel: 'Leverage machine',
    equipmentIds: ['cable_pulley'],
    bodyPart: 'upper legs',
    target: 'quads',
    secondaryMuscles: ['glutes'],
    difficulty: 'beginner',
    category: 'strength',
  }),
  entry('0194', 'close-grip-push-up-on-knees', 'Close-Grip Push-Up (On Knees)', {
    equipmentLabel: 'Bodyweight',
    equipmentIds: [],
    bodyPart: 'upper arms',
    target: 'triceps',
    secondaryMuscles: ['pectorals', 'delts'],
    difficulty: 'beginner',
    category: 'strength',
  }),
  entry('0211', 'nordic-hamstring-curl', 'Nordic Hamstring Curl', {
    equipmentLabel: 'Bodyweight',
    equipmentIds: [],
    bodyPart: 'upper legs',
    target: 'hamstrings',
    secondaryMuscles: ['glutes', 'abs'],
    difficulty: 'intermediate',
    category: 'strength',
  }),
  entry('0262', 'triceps-dip', 'Triceps Dip', {
    equipmentLabel: 'Dip bars',
    equipmentIds: ['dip_bars'],
    bodyPart: 'upper arms',
    target: 'triceps',
    secondaryMuscles: ['pectorals', 'delts'],
    difficulty: 'beginner',
    category: 'strength',
  }),
]);

const normalize = (value) => String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const BY_NAME = new Map();
for (const demo of VITAL_DEMOS) {
  BY_NAME.set(normalize(demo.name), demo);
  BY_NAME.set(normalize(demo.slug), demo);
}

/** Match a Vital free-pack demo by exercise name or slug, or null. */
export function vitalDemoForExercise(nameOrSlug) {
  if (!nameOrSlug) return null;
  return BY_NAME.get(normalize(nameOrSlug)) || null;
}
