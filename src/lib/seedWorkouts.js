import { db } from './firestore';
import { getDoc, setDoc, deleteDoc, doc } from 'firebase/firestore/lite';

// Built-in library v2 (1.6.10): curated bodyweight workouts built from
// the self-shot exercise registry (src/lib/exerciseVideos.js), plus a Vital
// Animations circuit using the nine clips from Vital's free pack (480p).
// Equipment batches append here as their demo clips land. Every exercise name
// matches a registry entry exactly so demos resolve to the real clips.
export const BUILTIN_WORKOUTS = [
  { id:'bw-foundations', title:'Full Body Foundations', category:'full_body', type:'strength', duration:25, difficulty:'beginner', calories_estimate:180, equipment:'None', description:'The essential movements, done well. Squat, push, lunge, bridge, plank — a complete session with zero equipment.', exercises:[{name:'Bodyweight Squat',sets:3,reps:12},{name:'Standard Push-Up',sets:3,reps:10},{name:'Reverse Lunge',sets:3,reps:8},{name:'Glute Bridge',sets:3,reps:15},{name:'Forearm Plank',sets:3,duration:40},{name:'Dead Bug',sets:3,reps:10}] },
  { id:'bw-push-power', title:'Push Power', category:'upper_body', type:'strength', duration:30, difficulty:'intermediate', calories_estimate:220, equipment:'None', description:'Six push-up variations that build a stronger chest, shoulders and triceps — no equipment, all angles.', exercises:[{name:'Standard Push-Up',sets:4,reps:12},{name:'Wide Push-Up',sets:3,reps:12},{name:'Diamond Push-Up',sets:3,reps:10},{name:'Pike Push-Up',sets:3,reps:8},{name:'Archer Push-Up',sets:3,reps:6},{name:'Scapular Push-Up',sets:2,reps:10}] },
  { id:'bw-legs-glutes', title:'Legs & Glutes', category:'full_body', type:'strength', duration:35, difficulty:'intermediate', calories_estimate:280, equipment:'None', description:'Squat, lunge and bridge patterns for strong legs and glutes, finishing with a wall sit burner.', exercises:[{name:'Bodyweight Squat',sets:3,reps:15},{name:'Jump Squat',sets:3,reps:12},{name:'Reverse Lunge',sets:3,reps:10},{name:'Side Lunge',sets:2,reps:10},{name:'Curtsy Lunge',sets:2,reps:8},{name:'Single-Leg Glute Bridge',sets:3,reps:12},{name:'Wall Sit',sets:2,duration:45},{name:'Standing Calf Raise',sets:3,reps:20}] },
  { id:'bw-core-crusher', title:'Core Crusher', category:'core', type:'strength', duration:20, difficulty:'beginner', calories_estimate:140, equipment:'None', description:'Planks, dead bugs and hollow holds for a rock-solid core — quality reps, zero equipment.', exercises:[{name:'Forearm Plank',sets:3,duration:45},{name:'Side Plank',sets:3,duration:30},{name:'Dead Bug',sets:3,reps:12},{name:'Hollow Body Hold',sets:3,duration:30},{name:'Bicycle Crunch',sets:3,reps:20},{name:'Leg Raises',sets:3,reps:12}] },
  { id:'bw-hiit-sweat', title:'HIIT Sweat Session', category:'full_body', type:'hiit', duration:25, difficulty:'advanced', calories_estimate:320, equipment:'None', description:'High-intensity intervals: jumps, climbers and burpees built to spike your heart rate and torch calories.', exercises:[{name:'Jump Squat',sets:4,reps:15},{name:'Mountain Climbers',sets:4,duration:40},{name:'Burpee',sets:4,reps:10},{name:'Standard Push-Up',sets:4,reps:12},{name:'Walking Lunge',sets:3,reps:20},{name:'Bicycle Crunch',sets:3,reps:20}] },
  { id:'bw-starter-strength', title:'Starter Strength', category:'full_body', type:'strength', duration:20, difficulty:'beginner', calories_estimate:120, equipment:'None', description:'A gentle on-ramp: five foundational moves at an easy pace. Perfect first week of training.', exercises:[{name:'Bodyweight Squat',sets:2,reps:10},{name:'Scapular Push-Up',sets:2,reps:8},{name:'Glute Bridge',sets:2,reps:12},{name:'Dead Bug',sets:2,reps:8},{name:'Forearm Plank',sets:2,duration:30}] },
  { id:'bw-glute-focus', title:'Glute Focus', category:'full_body', type:'strength', duration:25, difficulty:'intermediate', calories_estimate:190, equipment:'None', description:'Bridges and lunges that put glutes first — single-leg work included for balanced strength.', exercises:[{name:'Glute Bridge',sets:4,reps:15},{name:'Single-Leg Glute Bridge',sets:3,reps:12},{name:'Reverse Lunge',sets:3,reps:10},{name:'Curtsy Lunge',sets:3,reps:8},{name:'Standing Calf Raise',sets:3,reps:15}] },
  { id:'bw-pushup-progression', title:'Push-Up Progression', category:'upper_body', type:'strength', duration:20, difficulty:'beginner', calories_estimate:150, equipment:'None', description:'Climb the push-up ladder from scapular control to pseudo planche leans, one variation at a time.', exercises:[{name:'Scapular Push-Up',sets:2,reps:10},{name:'Standard Push-Up',sets:3,reps:12},{name:'Wide Push-Up',sets:3,reps:10},{name:'Diamond Push-Up',sets:3,reps:8},{name:'Archer Push-Up',sets:3,reps:6},{name:'Pseudo Planche Push-Up',sets:2,reps:6}] },
  { id:'bw-core-calm', title:'Core & Calm', category:'core', type:'strength', duration:15, difficulty:'beginner', calories_estimate:90, equipment:'None', description:'Slow, controlled core work for easy days and active recovery between harder sessions.', exercises:[{name:'Dead Bug',sets:2,reps:10},{name:'Hollow Body Hold',sets:2,duration:20},{name:'Side Plank',sets:2,duration:20},{name:'Glute Bridge',sets:2,reps:12},{name:'Wall Sit',sets:2,duration:30}] },
  { id:'bw-burn-express', title:'Full Body Burn — Express', category:'full_body', type:'hiit', duration:15, difficulty:'intermediate', calories_estimate:210, equipment:'None', description:'Fifteen minutes, five moves, no hiding. Burpees, jumps, climbers, push-ups and crunches back to back.', exercises:[{name:'Burpee',sets:3,reps:8},{name:'Jump Squat',sets:3,reps:12},{name:'Mountain Climbers',sets:3,duration:30},{name:'Standard Push-Up',sets:3,reps:10},{name:'Bicycle Crunch',sets:2,reps:20}] },
  // All nine exercises from Vital Animations' free pack. Every name resolves to
  // a bundled 480p clip (src/lib/vitalDemos.js), so each move plays its Vital
  // demo in the workout detail, player and exercise browser.
  { id:'vital-gym-circuit', title:'Vital Gym Circuit', category:'full_body', type:'strength', duration:35, difficulty:'intermediate', calories_estimate:300, equipment:'Leverage machines, dumbbells, barbell, bench, dip bars', description:'All nine Vital Animations exercises in one full-body gym session — front squat, leg extension, leg curl, Nordic curl, chest press, lateral raise, dips, close-grip push-ups and biceps curls. Every move plays its Vital 480p demo.', exercises:[{name:'Barbell Clean-Grip Front Squat',sets:4,reps:6},{name:'Lever Leg Extension',sets:3,reps:12},{name:'Lever Lying Leg Curl',sets:3,reps:12},{name:'Nordic Hamstring Curl',sets:3,reps:8},{name:'Lever Chest Press',sets:3,reps:10},{name:'Dumbbell Incline One Arm Lateral Raise',sets:3,reps:12},{name:'Triceps Dip',sets:3,reps:10},{name:'Close-Grip Push-Up (On Knees)',sets:3,reps:12},{name:'Dumbbell Biceps Curl',sets:3,reps:12}] },
];

// Retired stock-library ids. Remote copies in Firestore are filtered out
// for every user (workoutLibrary.js) and deleted by the dev seed below,
// so history deep-links to them degrade gracefully instead of vanishing
// silently for everyone else.
export const RETIRED_WORKOUT_IDS = Object.freeze([
  'hiit-cardio',
  'full-body-strength',
  'mobility-reset',
  'yoga-meditation',
  'vinyasa-flow',
  'quick-cardio',
  'inferno-hiit',
  'power-strength',
  'core-crusher',
  'recovery-flow',
  'sprint-intervals',
  'upper-body-blast',
]);

const SEEDED_KEY = 'xfit_workouts_seeded_v4';

export async function seedWorkouts(uid) {
  // Only attempt seeding for the dev account — regular users can't write to /workouts
  const devUid = import.meta.env.VITE_DEV_UID;
  if (!uid || uid !== devUid) return;
  // Only run once per browser session
  if (sessionStorage.getItem(SEEDED_KEY)) return;
  sessionStorage.setItem(SEEDED_KEY, '1');
  try {
    const allWorkouts = [...BUILTIN_WORKOUTS];
    for (const w of allWorkouts) {
      const ref = doc(db, 'workouts', w.id);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, w);
      }
    }
    // Retired stock library (and the older 'locked-in'): remove remote
    // copies so the shared library matches the bundled catalog.
    for (const id of [...RETIRED_WORKOUT_IDS, 'locked-in']) {
      const old = doc(db, 'workouts', id);
      if ((await getDoc(old)).exists()) await deleteDoc(old);
    }
  } catch(e) {
    console.warn('Seed workouts error:', e);
  }
}
