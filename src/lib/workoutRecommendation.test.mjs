import test from 'node:test'
import assert from 'node:assert/strict'
import {
  pickRecommendedWorkout,
  pickShorterWorkout,
  scoreWorkout,
  workoutTypeLabel,
} from './workoutRecommendation.js'

const WORKOUTS = [
  { id: 'hiit-cardio', title: 'Athletic HIIT Cardio', type: 'hiit', difficulty: 'advanced', duration: 30 },
  { id: 'full-body-strength', title: 'Full Body Strength', type: 'strength', difficulty: 'intermediate', duration: 45 },
  { id: 'mobility-reset', title: 'Mobility Reset', type: 'mobility', difficulty: 'beginner', duration: 20 },
  { id: 'yoga-meditation', title: 'Mindful Meditation Flow', type: 'yoga', difficulty: 'beginner', duration: 15 },
  { id: 'vinyasa-flow', title: 'Vinyasa Power Flow', type: 'yoga', difficulty: 'intermediate', duration: 35 },
  { id: 'quick-cardio', title: 'Quick Cardio Burst', type: 'cardio', difficulty: 'beginner', duration: 15 },
  { id: 'inferno-hiit', title: 'Inferno HIIT Burn', type: 'hiit', difficulty: 'advanced', duration: 40 },
  { id: 'power-strength', title: 'Power Strength', type: 'strength', difficulty: 'advanced', duration: 50 },
  { id: 'core-crusher', title: 'Core Crusher', type: 'strength', difficulty: 'intermediate', duration: 5 },
  { id: 'recovery-flow', title: 'Recovery Flow', type: 'mobility', difficulty: 'beginner', duration: 30 },
  { id: 'sprint-intervals', title: 'Sprint Intervals', type: 'cardio', difficulty: 'intermediate', duration: 20 },
  { id: 'upper-body-blast', title: 'Upper Body Blast', type: 'strength', difficulty: 'intermediate', duration: 35 },
]

const pick = (profile, extra = {}) => pickRecommendedWorkout(WORKOUTS, {
  profile,
  dayKey: '2026-12-06',
  ...extra,
})

test('weight-loss goal picks conditioning instead of the first core workout', () => {
  const workout = pick({ fitness_goal: 'lose_weight', experience_level: 'beginner', session_minutes: 30 })
  assert.equal(workout.id, 'quick-cardio')
  assert.notEqual(workout.id, 'core-crusher')
})

test('muscle-building goal picks a strength session', () => {
  const workout = pick({ fitness_goal: 'build_muscle', experience_level: 'beginner', session_minutes: 30 })
  assert.equal(workout.id, 'upper-body-blast')
})

test('flexibility goal picks mobility or yoga', () => {
  const workout = pick({ fitness_goal: 'flexibility', experience_level: 'beginner', session_minutes: 30 })
  assert.ok(['recovery-flow', 'mobility-reset'].includes(workout.id))
})

test('never recommends a workout already placed in the weekly plan', () => {
  const workout = pick(
    { fitness_goal: 'lose_weight', experience_level: 'beginner', session_minutes: 30 },
    { plannedIds: ['quick-cardio'] },
  )
  assert.equal(workout.id, 'sprint-intervals')
})

test('preferred training types add weight to the score', () => {
  const profile = { fitness_goal: 'flexibility', experience_level: 'beginner', session_minutes: 30 }
  const yoga = WORKOUTS.find((w) => w.id === 'vinyasa-flow')
  const withoutPreference = scoreWorkout(yoga, { profile })
  const withPreference = scoreWorkout(yoga, { profile: { ...profile, preferred_types: ['yoga'] } })
  assert.ok(withPreference > withoutPreference)
})

test('recent repeat sessions lose score and the exact same workout loses more', () => {
  const profile = { fitness_goal: 'build_muscle', experience_level: 'intermediate', session_minutes: 30 }
  const base = scoreWorkout(WORKOUTS.find((w) => w.id === 'upper-body-blast'), { profile })
  const repeatedType = scoreWorkout(WORKOUTS.find((w) => w.id === 'upper-body-blast'), {
    profile,
    logs: [
      { workout_type: 'strength' },
      { workout_type: 'strength' },
    ],
  })
  const repeatedWorkout = scoreWorkout(WORKOUTS.find((w) => w.id === 'upper-body-blast'), {
    profile,
    logs: [{ workout_id: 'upper-body-blast', workout_type: 'strength' }],
  })
  assert.ok(repeatedType < base)
  assert.ok(repeatedWorkout < repeatedType)
})

test('default profile rotates equally suitable sessions instead of always picking Core Crusher', () => {
  const picks = new Set()
  for (let day = 1; day <= 14; day += 1) {
    const workout = pickRecommendedWorkout(WORKOUTS, {
      profile: {},
      dayKey: `2026-12-${String(day).padStart(2, '0')}`,
    })
    picks.add(workout.id)
  }
  assert.ok(picks.size > 1)
  assert.ok(!picks.has('core-crusher'))
})

test('returns null when the library is empty or everything is planned', () => {
  assert.equal(pickRecommendedWorkout([], {}), null)
  assert.equal(pickRecommendedWorkout(WORKOUTS, { plannedIds: WORKOUTS.map((w) => w.id) }), null)
})

test('subset rule: fully-owned beats one-missing-piece beats incompatible', () => {
  const workout = {
    id: 'barbell-day',
    title: 'Barbell Day',
    type: 'strength',
    difficulty: 'intermediate',
    duration: 45,
    exercises: [
      { name: 'Custom Squat', equipment: 'Barbell, power rack' },
      { name: 'Custom Pull', equipment: 'Barbell, pull-up bar' },
    ],
  }
  const base = { fitness_goal: 'build_muscle', experience_level: 'intermediate', session_minutes: 45 }
  const full = scoreWorkout(workout, { profile: { ...base, equipment_access: ['barbell', 'power_rack', 'pull_up_bar'] } })
  const swap = scoreWorkout(workout, { profile: { ...base, equipment_access: ['barbell', 'power_rack'] } })
  const lacking = scoreWorkout(workout, { profile: { ...base, equipment_access: ['dumbbells'] } })
  const none = scoreWorkout(workout, { profile: { ...base, equipment_access: ['none'] } })
  assert.ok(full > swap, 'full subset should outrank one-missing-piece')
  assert.ok(swap > lacking, 'one-missing-piece should outrank incompatible')
  assert.ok(lacking < full)
  assert.ok(none < swap)
})

test('labels HIIT and run types consistently', () => {
  assert.equal(workoutTypeLabel({ type: 'hiit' }), 'HIIT')
  assert.equal(workoutTypeLabel({ type: 'run' }), 'Cardio')
})


test('equipment access boosts compatible workouts and sinks incompatible ones', () => {
  const dumbbellWorkout = { id: 'db-press', title: 'Dumbbell Press', type: 'strength', difficulty: 'intermediate', duration: 30, equipment: 'Dumbbells' }
  const baseProfile = { fitness_goal: 'build_muscle', experience_level: 'intermediate', session_minutes: 30 }
  const unspecified = scoreWorkout(dumbbellWorkout, { profile: baseProfile })
  const withBells = scoreWorkout(dumbbellWorkout, { profile: { ...baseProfile, equipment_access: ['dumbbells'] } })
  const noEquipment = scoreWorkout(dumbbellWorkout, { profile: { ...baseProfile, equipment_access: ['none'] } })
  assert.ok(withBells > unspecified)
  assert.ok(noEquipment < unspecified)
})

test('recommendation skips gear workouts for a no-equipment user when an alternative exists', () => {
  const list = [
    { id: 'db-only', title: 'Dumbbell Only Session', type: 'strength', difficulty: 'intermediate', duration: 30, equipment: 'Dumbbells' },
    { id: 'bodyweight', title: 'Bodyweight Session', type: 'strength', difficulty: 'intermediate', duration: 30, equipment: 'No equipment' },
  ]
  const workout = pickRecommendedWorkout(list, {
    profile: { fitness_goal: 'build_muscle', experience_level: 'intermediate', session_minutes: 30, equipment_access: ['none'] },
    dayKey: '2026-12-06',
  })
  assert.equal(workout.id, 'bodyweight')
})


test('recommendation uses exercise names to skip gear workouts for bodyweight-only users', () => {
  const list = [
    { id: 'db-legs', title: 'Dumbbell Legs', type: 'strength', difficulty: 'intermediate', duration: 30,
      exercises: [{ name: 'Dumbbell Goblet Squat', sets: 3, reps: '12' }] },
    { id: 'bw-core', title: 'Bodyweight Core', type: 'strength', difficulty: 'intermediate', duration: 30,
      exercises: [{ name: 'Side Plank', sets: 3, reps: '40' }] },
  ]
  const workout = pickRecommendedWorkout(list, {
    profile: { fitness_goal: 'build_muscle', experience_level: 'intermediate', session_minutes: 30, equipment_access: ['none'] },
    dayKey: '2026-12-06',
  })
  assert.equal(workout.id, 'bw-core')
})

test('pickShorterWorkout only returns profile-compatible sessions that are actually shorter', () => {
  // Use sets within the setup screen’s ten-minute timer limit.
  const current = { id: 'current', title: 'Current', type: 'strength', duration: 40 };
  const library = [
    { id: 'db-short', title: 'DB Short', type: 'strength', duration: 10, exercises: [{ name: 'Dumbbell Biceps Curl', sets: 1, reps: '1', duration: 600 }] },
    { id: 'bw-short', title: 'BW Short', type: 'strength', duration: 15, exercises: [{ name: 'Push-Up', sets: 3, reps: '1', duration: 300, rest_seconds: 0 }] },
    { id: 'bw-long', title: 'BW Long', type: 'strength', duration: 30, exercises: [{ name: 'Supported Deep Squat', sets: 3, reps: '1', duration: 600, rest_seconds: 0 }] },
  ]
  const none = { equipment_access: ['none'] };
  assert.equal(pickShorterWorkout(library, current, 40, none)?.id, 'bw-long');
  assert.equal(pickShorterWorkout(library, current, 20, none)?.id, 'bw-short');
  assert.equal(pickShorterWorkout(library, current, 10, none), null);
  assert.equal(pickShorterWorkout(library, current, 40, { equipment_access: ['dumbbells'] })?.id, 'bw-long');
  // Unknown profile keeps the original unfiltered choice (closest shorter match).
  assert.equal(pickShorterWorkout(library, current, 40, {})?.id, 'bw-long');
  assert.equal(pickShorterWorkout([], current, 40, none), null);
})
