import { db } from './firestore';
import { getDoc, setDoc, deleteDoc, doc } from 'firebase/firestore/lite';

// Built-in library (480p exercise demo package).
// Every exercise name matches a packaged exercise (src/data/vitalExercises.js)
// so demos resolve to the bundled 480p clips.
export const BUILTIN_WORKOUTS = [
  {id:"vital-full-body", title:"Full Body", category:"full_body", type:"strength", duration:40, difficulty:"beginner", calories_estimate:280, equipment:"Dumbbells, barbell, bodyweight", description:"A balanced full-body session with clear demos for every move.", exercises:[{name:"Dumbbell Goblet Squat",sets:3,reps:12},{name:"Incline Dumbbell Chest Press",sets:3,reps:10},{name:"Dumbbell Bent Over Row",sets:3,reps:10},{name:"Dumbbell Reverse Lunge",sets:3,reps:10},{name:"Dumbbell Seated Shoulder Press",sets:3,reps:10},{name:"Flat Bench Lying Leg Raise",sets:3,reps:12}]},
  {id:"vital-upper-body", title:"Upper Body", category:"upper_body", type:"strength", duration:40, difficulty:"intermediate", calories_estimate:260, equipment:"Dumbbells, cable, bodyweight", description:"Chest, back, shoulders and arms \u2014 with a clear demo for every move.", exercises:[{name:"Incline Dumbbell Chest Press",sets:4,reps:10},{name:"Seated Cable Row",sets:4,reps:10},{name:"Dumbbell Seated Shoulder Press",sets:3,reps:10},{name:"Dumbbell Biceps Curl",sets:3,reps:12},{name:"Cable Rope Triceps Pushdown",sets:3,reps:12},{name:"Standing Dumbbell Front Raise",sets:3,reps:12}]},
  {id:"vital-lower-body", title:"Lower Body", category:"lower_body", type:"strength", duration:40, difficulty:"intermediate", calories_estimate:300, equipment:"Dumbbells, barbell, bodyweight", description:"Legs and glutes with clean demos for every rep.", exercises:[{name:"Barbell Back Squat",sets:4,reps:8},{name:"Dumbbell Romanian Deadlift",sets:3,reps:10},{name:"Bodyweight Forward Lunge",sets:3,reps:12},{name:"Dumbbell Bulgarian Split Squat",sets:3,reps:10},{name:"Standing Bodyweight Calf Raise",sets:3,reps:15},{name:"Glute Bridge",sets:3,reps:12}]},
  {id:"vital-push-day", title:"Push Day", category:"upper_body", type:"strength", duration:45, difficulty:"intermediate", calories_estimate:280, equipment:"Barbell, dumbbells, cable", description:"Push-focused strength: chest, shoulders, triceps.", exercises:[{name:"Barbell Bench Press",sets:4,reps:8},{name:"Incline Dumbbell Chest Press",sets:3,reps:10},{name:"Dumbbell Seated Shoulder Press",sets:3,reps:10},{name:"Dumbbell Lateral Raise",sets:3,reps:12},{name:"Cable Rope Triceps Pushdown",sets:3,reps:12},{name:"Standing Dumbbell Front Raise",sets:2,reps:12}]},
  {id:"vital-pull-day", title:"Pull Day", category:"upper_body", type:"strength", duration:45, difficulty:"intermediate", calories_estimate:280, equipment:"Barbell, dumbbells, cable", description:"Pull-focused strength: back, rear shoulders, biceps.", exercises:[{name:"Close-Grip V-Bar Lat Pulldown",sets:4,reps:10},{name:"Seated Cable Row",sets:4,reps:10},{name:"Dumbbell Bent Over Row",sets:3,reps:10},{name:"Half-Kneeling Cable Rope Face Pull",sets:3,reps:12},{name:"Dumbbell Biceps Curl",sets:3,reps:12},{name:"Cable Shrug",sets:3,reps:12}]},
  {id:"vital-leg-day", title:"Leg Day", category:"lower_body", type:"strength", duration:45, difficulty:"intermediate", calories_estimate:320, equipment:"Barbell, leverage machines, dumbbells", description:"A complete leg session with squat, hinge and isolation moves.", exercises:[{name:"Barbell Back Squat",sets:4,reps:8},{name:"Barbell Romanian Deadlift",sets:3,reps:10},{name:"Seated Machine Leg Extension",sets:3,reps:12},{name:"Machine Lying Leg Curl",sets:3,reps:12},{name:"Bodyweight Forward Lunge",sets:3,reps:10},{name:"Standing Bodyweight Calf Raise",sets:4,reps:15}]},
  {id:"vital-core", title:"Core", category:"core", type:"strength", duration:20, difficulty:"beginner", calories_estimate:140, equipment:"Bodyweight, dumbbell", description:"Core-focused exercises with guided demos.", exercises:[{name:"Flat Bench Lying Leg Raise",sets:3,reps:12},{name:"Standing Oblique Crunch",sets:3,reps:20},{name:"Side Plank Hold With Hand On Hip",sets:3,reps:30},{name:"Glute Bridge",sets:3,reps:12},{name:"Reverse Crunch",sets:3,reps:12}]},
  {id:"vital-bodyweight", title:"Bodyweight", category:"full_body", type:"strength", duration:30, difficulty:"beginner", calories_estimate:200, equipment:"Bodyweight", description:"No equipment needed. Bodyweight-only exercises you can do anywhere.", exercises:[{name:"Close-Grip Push-Up",sets:3,reps:12},{name:"Bodyweight Forward Lunge",sets:3,reps:12},{name:"Glute Bridge",sets:3,reps:12},{name:"Standing Oblique Crunch",sets:3,reps:20},{name:"Side Plank Hold With Hand On Hip",sets:3,reps:30},{name:"Reverse Crunch",sets:3,reps:12}]},
  {id:"vital-dumbbell-only", title:"Dumbbell Only", category:"full_body", type:"strength", duration:35, difficulty:"beginner", calories_estimate:250, equipment:"Dumbbells", description:"A full-body workout using only dumbbells. Every move has a demo.", exercises:[{name:"Dumbbell Goblet Squat",sets:3,reps:12},{name:"Incline Dumbbell Chest Press",sets:3,reps:10},{name:"Dumbbell Bent Over Row",sets:3,reps:10},{name:"Dumbbell Romanian Deadlift",sets:3,reps:10},{name:"Dumbbell Lateral Raise",sets:3,reps:12},{name:"Dumbbell Biceps Curl",sets:3,reps:12}]},
  {id:"vital-barbell-strength", title:"Barbell Strength", category:"full_body", type:"strength", duration:45, difficulty:"intermediate", calories_estimate:320, equipment:"Barbell, bench", description:"Classic barbell strength training with exercise demos.", exercises:[{name:"Barbell Back Squat",sets:4,reps:6},{name:"Barbell Bench Press",sets:4,reps:6},{name:"Bent-Over Barbell Row",sets:4,reps:8},{name:"Barbell Romanian Deadlift",sets:3,reps:8},{name:"Standing Dumbbell Shoulder Press",sets:3,reps:8}]},
  {id:"vital-stretch-mobility", title:"Stretch & Mobility", category:"mobility", type:"mobility", duration:20, difficulty:"beginner", calories_estimate:80, equipment:"Bodyweight", description:"Stretching and mobility work to recover and move better.", exercises:[{name:"Standing Side Neck Stretch",sets:2,reps:30},{name:"Standing Dynamic Chest Stretch",sets:2,reps:30},{name:"Standing Overhead Triceps Stretch",sets:2,reps:30},{name:"Standing Cross-Body Shoulder Stretch",sets:2,reps:30},{name:"Quadruped Quad Stretch",sets:2,reps:30}]},
  {id:"vital-gym-circuit", title:"Gym Circuit", category:"full_body", type:"strength", duration:35, difficulty:"intermediate", calories_estimate:300, equipment:"Leverage machines, dumbbells, barbell, bench, dip bars", description:"A full-body gym circuit \u2014 squat, press, curl and core with a demo for every move.", exercises:[{name:"Clean-Grip Barbell Front Squat",sets:4,reps:6},{name:"Seated Machine Leg Extension",sets:3,reps:12},{name:"Machine Lying Leg Curl",sets:3,reps:12},{name:"Seated Machine Chest Press",sets:3,reps:10},{name:"Dumbbell Lateral Raise",sets:3,reps:12},{name:"Dip Station Tricep Dip",sets:3,reps:10},{name:"Dumbbell Biceps Curl",sets:3,reps:12}]},
  {id:"vital-beginner-bodyweight", title:"Beginner Bodyweight", category:"full_body", type:"strength", duration:25, difficulty:"beginner", calories_estimate:180, equipment:"Bodyweight", description:"A simple full-body routine for getting started — no equipment needed.", exercises:[{name:"Bodyweight Squat",sets:3,reps:12},{name:"Push-Up",sets:3,reps:10},{name:"Glute Bridge",sets:3,reps:12},{name:"Standing Oblique Crunch",sets:3,reps:20},{name:"Reverse Crunch",sets:3,reps:12},{name:"Forearm Plank Hold",sets:3,reps:30}]},
  {id:"vital-glutes-legs", title:"Glutes & Legs", category:"lower_body", type:"strength", duration:35, difficulty:"beginner", calories_estimate:260, equipment:"Dumbbells, bodyweight", description:"Build lower-body strength with glute- and leg-focused movements.", exercises:[{name:"Dumbbell Goblet Squat",sets:3,reps:12},{name:"Dumbbell Romanian Deadlift",sets:3,reps:10},{name:"Dumbbell Reverse Lunge",sets:3,reps:10},{name:"Glute Bridge",sets:3,reps:15},{name:"Bodyweight Squat",sets:3,reps:15},{name:"Standing Bodyweight Calf Raise",sets:3,reps:20}]},
  {id:"vital-upper-dumbbell", title:"Upper Body Dumbbell", category:"upper_body", type:"strength", duration:35, difficulty:"beginner", calories_estimate:240, equipment:"Dumbbells, bench", description:"An easy dumbbell session for arms, shoulders, chest, and back.", exercises:[{name:"Incline Dumbbell Chest Press",sets:3,reps:10},{name:"Bent-Over Dumbbell Row",sets:3,reps:10},{name:"Seated Dumbbell Shoulder Press",sets:3,reps:10},{name:"Dumbbell Biceps Curl",sets:3,reps:12},{name:"Standing Overhead Dumbbell Triceps Extension",sets:3,reps:12},{name:"Dumbbell Lateral Raise",sets:3,reps:12}]},
  {id:"vital-core-burn", title:"Core Burn", category:"core", type:"strength", duration:20, difficulty:"beginner", calories_estimate:150, equipment:"Bodyweight", description:"A focused core workout for abs, stability, and control.", exercises:[{name:"Bicycle Crunch",sets:3,reps:20},{name:"Reverse Crunch",sets:3,reps:12},{name:"Mountain Climber",sets:3,reps:20},{name:"Forearm Plank Hold",sets:3,reps:30},{name:"Dead Bug",sets:3,reps:10},{name:"Glute Bridge",sets:3,reps:12}]},
  {id:"vital-hiit-conditioning", title:"HIIT Conditioning", category:"cardio", type:"cardio", duration:20, difficulty:"intermediate", calories_estimate:220, equipment:"Bodyweight", description:"A quick conditioning circuit to raise your heart rate and break a sweat.", exercises:[{name:"Jumping Jacks",sets:3,reps:30},{name:"High Knees",sets:3,reps:30},{name:"Mountain Climber",sets:3,reps:20},{name:"Bodyweight Squat",sets:3,reps:15},{name:"Push-Up",sets:3,reps:10},{name:"Half Burpee",sets:3,reps:10}]},
  {id:"vital-arms-shoulders", title:"Arms & Shoulders", category:"upper_body", type:"strength", duration:30, difficulty:"intermediate", calories_estimate:220, equipment:"Dumbbells", description:"Build your arms and shoulders with simple dumbbell movements.", exercises:[{name:"Seated Dumbbell Shoulder Press",sets:3,reps:10},{name:"Dumbbell Lateral Raise",sets:3,reps:12},{name:"Standing Dumbbell Front Raise",sets:3,reps:12},{name:"Standing Dumbbell Bicep Curl",sets:3,reps:12},{name:"Standing Dumbbell Hammer Curl",sets:3,reps:12},{name:"Standing Overhead Dumbbell Triceps Extension",sets:3,reps:12}]},
  {id:"vital-lower-bodyweight", title:"Lower Body Bodyweight", category:"lower_body", type:"strength", duration:25, difficulty:"beginner", calories_estimate:180, equipment:"Bodyweight", description:"Strengthen your legs and glutes anywhere with no equipment.", exercises:[{name:"Bodyweight Squat",sets:3,reps:15},{name:"Bodyweight Forward Lunge",sets:3,reps:12},{name:"Glute Bridge",sets:3,reps:15},{name:"Wall Sit Hold",sets:3,reps:30},{name:"Standing Bodyweight Calf Raise",sets:3,reps:20},{name:"Reverse Crunch",sets:3,reps:12}]},
  {id:"vital-full-body-stretch", title:"Full Body Stretch", category:"mobility", type:"mobility", duration:15, difficulty:"beginner", calories_estimate:60, equipment:"Bodyweight", description:"A gentle full-body stretch routine to improve mobility and recover.", exercises:[{name:"Standing Side Neck Stretch",sets:2,reps:30},{name:"Standing Dynamic Chest Stretch",sets:2,reps:30},{name:"Standing Overhead Triceps Stretch",sets:2,reps:30},{name:"Standing Cross-Body Shoulder Stretch",sets:2,reps:30},{name:"Quadruped Quad Stretch",sets:2,reps:30},{name:"Kneeling Hip Flexor Stretch With Overhead Reach",sets:2,reps:30}]},
];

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
