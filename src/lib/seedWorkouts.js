import { db } from './firestore';
import { getDoc, setDoc, deleteDoc, doc } from 'firebase/firestore/lite';

// Built-in library (Vital Animations 480p package).
// Every exercise name matches a Vital package exercise (src/data/vitalExercises.json)
// so demos resolve to the bundled Vital 480p clips.
export const BUILTIN_WORKOUTS = [
  {id:"vital-full-body", title:"Vital Full Body", category:"full_body", type:"strength", duration:40, difficulty:"beginner", calories_estimate:280, equipment:"Dumbbells, barbell, bodyweight", description:"A balanced full-body session built entirely from Vital Animations exercises. Clear demos for every move.", exercises:[{name:"Dumbbell Goblet Squat",sets:3,reps:12},{name:"Dumbbell Incline Bench Press",sets:3,reps:10},{name:"Dumbbell Bent Over Row",sets:3,reps:10},{name:"Dumbbell Rear Lunge",sets:3,reps:10},{name:"Dumbbell Seated Shoulder Press",sets:3,reps:10},{name:"Lying Leg Raise On Bench",sets:3,reps:12}]},
  {id:"vital-upper-body", title:"Vital Upper Body", category:"upper_body", type:"strength", duration:40, difficulty:"intermediate", calories_estimate:260, equipment:"Dumbbells, cable, bodyweight", description:"Chest, back, shoulders and arms \u2014 every exercise demonstrated with a Vital animation.", exercises:[{name:"Dumbbell Incline Bench Press",sets:4,reps:10},{name:"Cable Seated Row",sets:4,reps:10},{name:"Dumbbell Seated Shoulder Press",sets:3,reps:10},{name:"Dumbbell Incline Curl",sets:3,reps:12},{name:"Cable Pushdown",sets:3,reps:12},{name:"Dumbbell Front Raise",sets:3,reps:12}]},
  {id:"vital-lower-body", title:"Vital Lower Body", category:"lower_body", type:"strength", duration:40, difficulty:"intermediate", calories_estimate:300, equipment:"Dumbbells, barbell, bodyweight", description:"Legs and glutes with clean Vital demos for every rep.", exercises:[{name:"Barbell Full Squat",sets:4,reps:8},{name:"Dumbbell Romanian Deadlift",sets:3,reps:10},{name:"Forward Lunge",sets:3,reps:12},{name:"Dumbbell Single Leg Split Squat",sets:3,reps:10},{name:"Standing Calf Raise",sets:3,reps:15},{name:"Feet-Elevated Glute Bridge",sets:3,reps:12}]},
  {id:"vital-push-day", title:"Vital Push Day", category:"upper_body", type:"strength", duration:45, difficulty:"intermediate", calories_estimate:280, equipment:"Barbell, dumbbells, cable", description:"Push-focused strength: chest, shoulders, triceps.", exercises:[{name:"Barbell Bench Press",sets:4,reps:8},{name:"Dumbbell Incline Bench Press",sets:3,reps:10},{name:"Dumbbell Seated Shoulder Press",sets:3,reps:10},{name:"Dumbbell One-Arm Lateral Raise",sets:3,reps:12},{name:"Cable Pushdown",sets:3,reps:12},{name:"Dumbbell Front Raise",sets:2,reps:12}]},
  {id:"vital-pull-day", title:"Vital Pull Day", category:"upper_body", type:"strength", duration:45, difficulty:"intermediate", calories_estimate:280, equipment:"Barbell, dumbbells, cable", description:"Pull-focused strength: back, rear shoulders, biceps.", exercises:[{name:"Cable Close-Grip Lat Pulldown",sets:4,reps:10},{name:"Cable Seated Row",sets:4,reps:10},{name:"Dumbbell Bent Over Row",sets:3,reps:10},{name:"Kneeling Cable Rear Delt Row With Rope",sets:3,reps:12},{name:"Dumbbell Biceps Curl",sets:3,reps:12},{name:"Cable Shrug",sets:3,reps:12}]},
  {id:"vital-leg-day", title:"Vital Leg Day", category:"lower_body", type:"strength", duration:45, difficulty:"intermediate", calories_estimate:320, equipment:"Barbell, leverage machines, dumbbells", description:"A complete leg session with squat, hinge and isolation moves.", exercises:[{name:"Barbell Full Squat",sets:4,reps:8},{name:"Barbell Straight Leg Deadlift",sets:3,reps:10},{name:"Lever Leg Extension",sets:3,reps:12},{name:"Lever Lying Leg Curl",sets:3,reps:12},{name:"Forward Lunge",sets:3,reps:10},{name:"Standing Calf Raise",sets:4,reps:15}]},
  {id:"vital-core", title:"Vital Core", category:"core", type:"strength", duration:20, difficulty:"beginner", calories_estimate:140, equipment:"Bodyweight, dumbbell", description:"Core-focused Vital exercises with guided demos.", exercises:[{name:"Lying Leg Raise On Bench",sets:3,reps:12},{name:"Lying Oblique Crunch",sets:3,reps:20},{name:"Side Plank",sets:3,reps:30},{name:"Feet-Elevated Glute Bridge",sets:3,reps:12},{name:"Lying Reverse Crunch",sets:3,reps:12}]},
  {id:"vital-bodyweight", title:"Vital Bodyweight", category:"full_body", type:"strength", duration:30, difficulty:"beginner", calories_estimate:200, equipment:"Bodyweight", description:"No equipment needed. Bodyweight-only Vital exercises you can do anywhere.", exercises:[{name:"Close-Grip Push-Up",sets:3,reps:12},{name:"Forward Lunge",sets:3,reps:12},{name:"Feet-Elevated Glute Bridge",sets:3,reps:12},{name:"Lying Oblique Crunch",sets:3,reps:20},{name:"Side Plank",sets:3,reps:30},{name:"Lying Reverse Crunch",sets:3,reps:12}]},
  {id:"vital-dumbbell-only", title:"Vital Dumbbell Only", category:"full_body", type:"strength", duration:35, difficulty:"beginner", calories_estimate:250, equipment:"Dumbbells", description:"A full-body workout using only dumbbells. Every move has a Vital demo.", exercises:[{name:"Dumbbell Goblet Squat",sets:3,reps:12},{name:"Dumbbell Incline Bench Press",sets:3,reps:10},{name:"Dumbbell Bent Over Row",sets:3,reps:10},{name:"Dumbbell Romanian Deadlift",sets:3,reps:10},{name:"Dumbbell One-Arm Lateral Raise",sets:3,reps:12},{name:"Dumbbell Biceps Curl",sets:3,reps:12}]},
  {id:"vital-barbell-strength", title:"Vital Barbell Strength", category:"full_body", type:"strength", duration:45, difficulty:"intermediate", calories_estimate:320, equipment:"Barbell, bench", description:"Classic barbell strength training with Vital exercise demos.", exercises:[{name:"Barbell Full Squat",sets:4,reps:6},{name:"Barbell Bench Press",sets:4,reps:6},{name:"Barbell One Arm Bent Over Row",sets:4,reps:8},{name:"Barbell Straight Leg Deadlift",sets:3,reps:8},{name:"Dumbbell Standing Overhead Press",sets:3,reps:8}]},
  {id:"vital-stretch-mobility", title:"Vital Stretch & Mobility", category:"mobility", type:"mobility", duration:20, difficulty:"beginner", calories_estimate:80, equipment:"Bodyweight", description:"Stretching and mobility work from the Vital package to recover and move better.", exercises:[{name:"Standing Lateral Neck Stretch",sets:2,reps:30},{name:"Dynamic Chest Stretch",sets:2,reps:30},{name:"Triceps Stretch",sets:2,reps:30},{name:"Rear Deltoid Stretch",sets:2,reps:30},{name:"Kneeling Quadriceps Stretch",sets:2,reps:30}]},
  {id:"vital-gym-circuit", title:"Vital Gym Circuit", category:"full_body", type:"strength", duration:35, difficulty:"intermediate", calories_estimate:300, equipment:"Leverage machines, dumbbells, barbell, bench, dip bars", description:"A full-body gym circuit using Vital Animations exercises \u2014 squat, press, curl and core with a demo for every move.", exercises:[{name:"Barbell Clean-Grip Front Squat",sets:4,reps:6},{name:"Lever Leg Extension",sets:3,reps:12},{name:"Lever Lying Leg Curl",sets:3,reps:12},{name:"Lever Chest Press",sets:3,reps:10},{name:"Dumbbell Incline One Arm Lateral Raise",sets:3,reps:12},{name:"Triceps Dip",sets:3,reps:10},{name:"Dumbbell Biceps Curl",sets:3,reps:12}]},];

// Retired built-in ids from earlier libraries. Remote copies in Firestore are
// filtered out for every user (workoutLibrary.js) and deleted by the dev seed
// below, so history deep-links to them degrade gracefully.
export const RETIRED_WORKOUT_IDS = Object.freeze([
  'bw-foundations',
  'bw-push-power',
  'bw-legs-glutes',
  'bw-core-crusher',
  'bw-hiit-sweat',
  'bw-starter-strength',
  'bw-glute-focus',
  'bw-pushup-progression',
  'bw-core-calm',
  'bw-burn-express',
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

const SEEDED_KEY = 'xfit_workouts_seeded_v5';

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
