// Ready-made workouts for training splits. Exercise names come from the
// bundled 480p animation pack so every movement opens with a clean demo, and
// the Plan page adapts each template to the person's saved equipment.
// Exercise tuple: [name, sets, reps, restSeconds]  — or ['Side Plank', 'timed', seconds] for a hold.
const WARMUP = { name: 'Step-Back Overhead Reach', duration: 90, instructions: 'Easy pace to loosen shoulders and hips.' }

const mk = (rows) => [WARMUP, ...rows.map((r) => {
  if (r[1] === 'timed') return { name: r[0], sets: 3, duration: r[2] * 3 + 2 * 30, reps: '', rest_seconds: 30, instructions: `3 holds of ${r[2]} seconds.` }
  const [name, sets, reps, rest] = r
  const per = String(reps).match(/\d+/) ? Number(String(reps).match(/\d+/)[0]) : 10
  return { name, sets, reps: String(reps), rest_seconds: rest, duration: sets * per * 3 + (sets - 1) * rest, instructions: `Rest ${rest}s between sets.` }
})]

export const TEMPLATES = {
  push: { id: 'split-push', label: 'Push', title: 'Push Day', category: 'upper_body', difficulty: 'intermediate', equipment: 'Dumbbells, bench',
    description: 'Chest, shoulders and triceps.',
    exercises: mk([['Push-Up', 3, 12, 45], ['Dumbbell Incline Bench Press', 4, 10, 60], ['Dumbbell Seated Shoulder Press', 3, 10, 60], ['Dumbbell Incline Fly', 3, 10, 60], ['Dumbbell One-Arm Lateral Raise', 3, 15, 45], ['Dumbbell Standing Triceps Extension', 3, 12, 45]]) },
  pull: { id: 'split-pull', label: 'Pull', title: 'Pull Day', category: 'upper_body', difficulty: 'intermediate', equipment: 'Dumbbells, pull-up bar',
    description: 'Back, rear delts and biceps.',
    exercises: mk([['Pull-Up', 4, 8, 75], ['Dumbbell Bent Over Row', 4, 10, 60], ['Dumbbell One-Arm Row', 3, 10, 60], ['Dumbbell Lying Rear Delt Row', 3, 15, 45], ['Dumbbell Biceps Curl', 3, 12, 45], ['Dumbbell Hammer Curl', 3, 12, 45]]) },
  legs: { id: 'split-legs', label: 'Legs', title: 'Leg Day', category: 'lower_body', difficulty: 'intermediate', equipment: 'Dumbbells',
    description: 'Quads, hamstrings, glutes and calves.',
    exercises: mk([['Dumbbell Goblet Squat', 4, 12, 75], ['Dumbbell Romanian Deadlift', 4, 10, 75], ['Dumbbell Rear Lunge', 3, 12, 60], ['Dumbbell Single Leg Split Squat', 3, 10, 60], ['Feet-Elevated Glute Bridge', 3, 15, 45], ['Standing Calf Raise', 4, 15, 30]]) },
  upper: { id: 'split-upper', label: 'Upper', title: 'Upper Body', category: 'upper_body', difficulty: 'intermediate', equipment: 'Dumbbells, bench, pull-up bar',
    description: 'Push and pull in one session.',
    exercises: mk([['Dumbbell Incline Bench Press', 3, 10, 60], ['Dumbbell Bent Over Row', 3, 10, 60], ['Dumbbell Seated Shoulder Press', 3, 10, 60], ['Pull-Up', 3, 8, 75], ['Dumbbell Biceps Curl', 2, 12, 45], ['Dumbbell Standing Triceps Extension', 2, 12, 45]]) },
  lower: { id: 'split-lower', label: 'Lower', title: 'Lower Body', category: 'lower_body', difficulty: 'intermediate', equipment: 'Dumbbells',
    description: 'Legs, glutes and core.',
    exercises: mk([['Dumbbell Goblet Squat', 4, 12, 75], ['Dumbbell Romanian Deadlift', 4, 10, 75], ['Dumbbell Rear Lunge', 3, 12, 60], ['Feet-Elevated Glute Bridge', 3, 15, 45], ['Standing Calf Raise', 3, 15, 30], ['Side Plank', 'timed', 40]]) },
  full: { id: 'split-full', label: 'Full body', title: 'Full Body', category: 'full_body', difficulty: 'intermediate', equipment: 'Dumbbells',
    description: 'Every major muscle in one session.',
    exercises: mk([['Dumbbell Goblet Squat', 3, 12, 60], ['Push-Up', 3, 12, 45], ['Dumbbell Bent Over Row', 3, 10, 60], ['Dumbbell Seated Shoulder Press', 3, 10, 60], ['Dumbbell Romanian Deadlift', 3, 10, 60], ['Side Plank', 'timed', 40]]) },
  core: { id: 'split-core', label: 'Core', title: 'Core', category: 'core', difficulty: 'beginner', equipment: 'None',
    description: 'Abs and trunk stability.',
    exercises: mk([['Side Plank', 'timed', 40], ['Lying Oblique Crunch', 3, 20, 30], ['Lying Bicycle Crunch', 3, 20, 30], ['Lying Reverse Crunch', 3, 12, 30], ['Prone Alternating Leg Raise', 3, 12, 30]]) },
}

export const DAYS = [
  ['monday', 'Mon', 'Monday'], ['tuesday', 'Tue', 'Tuesday'], ['wednesday', 'Wed', 'Wednesday'], ['thursday', 'Thu', 'Thursday'],
  ['friday', 'Fri', 'Friday'], ['saturday', 'Sat', 'Saturday'], ['sunday', 'Sun', 'Sunday'],
]

// Mon → Sun. null = rest day.
export const PRESETS = [
  { id: 'ppl6', name: 'Push / Pull / Legs', sub: '6 days', week: ['push', 'pull', 'legs', 'push', 'pull', 'legs', null] },
  { id: 'ppl3', name: 'Push / Pull / Legs', sub: '3 days', week: ['push', null, 'pull', null, 'legs', null, null] },
  { id: 'split5', name: '5-day split', sub: 'Push, Pull, Legs, Upper, Lower', week: ['push', 'pull', 'legs', 'upper', 'lower', null, null] },
  { id: 'ul4', name: 'Upper / Lower', sub: '4 days', week: ['upper', 'lower', null, 'upper', 'lower', null, null] },
  { id: 'fb3', name: 'Full body', sub: '3 days', week: ['full', null, 'full', null, 'full', null, null] },
]

export const templateById = (workoutId) => Object.values(TEMPLATES).find((t) => t.id === workoutId) || null
