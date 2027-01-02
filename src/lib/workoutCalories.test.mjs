import test from 'node:test'
import assert from 'node:assert/strict'
import {
  catalogCalorieEstimate,
  estimateWorkoutCalories,
  capLoggedCalories,
  workoutReferenceSeconds,
  metForWorkout,
  weightKgFromProfile,
  DEFAULT_WEIGHT_KG,
  MAX_KCAL_PER_MINUTE,
} from './workoutCalories.js'

const coreCrusher = {
  id: 'core-crusher',
  type: 'strength',
  category: 'core',
  duration: 5,
  calories_estimate: 220,
  exercises: Array.from({ length: 5 }, () => ({ duration: 60 })),
}

const strengthPlan = { type: 'strength', difficulty: 'moderate', duration: 20 }

test('reference duration uses the catalog length, not the exercise sum', () => {
  const workout = { duration: 30, exercises: [{ duration: 60 }] }
  assert.equal(workoutReferenceSeconds(workout), 1800)
})

test('reference duration falls back to the exercise plan when there is no catalog value', () => {
  const workout = { exercises: [{ duration: 120 }, { duration: 180 }] }
  assert.equal(workoutReferenceSeconds(workout), 300)
})

test('core work uses the core MET, not the strength MET', () => {
  // 6.0 MET working, 12% rest at 1.5 MET.
  assert.equal(Number(metForWorkout(coreCrusher).toFixed(3)), 5.46)
  assert.ok(metForWorkout(coreCrusher) < metForWorkout({ type: 'strength' }))
  assert.ok(metForWorkout({ type: 'hiit' }) > metForWorkout({ type: 'strength' }))
  assert.ok(metForWorkout({ type: 'mindfulness' }) < metForWorkout({ type: 'yoga' }))
})

test('an inflated catalog estimate is ignored in favour of the MET model', () => {
  // 220 calories for five minutes of core work is ~44 cal/min. The MET model
  // prices 75 kg of core work at a realistic ~7.2 cal/min, so five minutes is ~36.
  assert.equal(catalogCalorieEstimate(coreCrusher), 36)
})

test('a five-minute core workout priced from real minutes', () => {
  assert.equal(estimateWorkoutCalories(coreCrusher, 300), 36)
  assert.equal(estimateWorkoutCalories(coreCrusher, 60), 7)
  assert.equal(estimateWorkoutCalories(coreCrusher, 71), 8)
  assert.equal(estimateWorkoutCalories(coreCrusher, 150), 18)
  assert.equal(estimateWorkoutCalories(coreCrusher, 75), 9)
})

test('extra time is not capped at a fraction of the catalog estimate', () => {
  // Ten minutes of the same circuit is priced from ten real minutes.
  assert.equal(estimateWorkoutCalories(coreCrusher, 600), 72)
})

test('zero time returns zero calories', () => {
  assert.equal(estimateWorkoutCalories(coreCrusher, 0), 0)
  assert.equal(estimateWorkoutCalories(coreCrusher, -10), 0)
  assert.equal(estimateWorkoutCalories(coreCrusher, null), 0)
})

test('four sessions in 37 minutes are not undercounted', () => {
  // The reported bug: four short sessions in 37 minutes totalled 253 cal
  // because each one was scaled down by its own catalog length. Priced from
  // real minutes at 75 kg a strength circuit is ~8.2 cal/min.
  const perSession = Math.round(37 * 60 / 4)
  const total = Array.from({ length: 4 }, () => estimateWorkoutCalories(strengthPlan, perSession))
    .reduce((sum, value) => sum + value, 0)
  assert.ok(total > 253, `expected more than the undercounted 253, got ${total}`)
  assert.ok(total > 280 && total < 360, `expected a realistic total, got ${total}`)
  // The same 37 minutes in one session is the same work.
  assert.ok(Math.abs(estimateWorkoutCalories(strengthPlan, 37 * 60) - total) <= 4)
})

test('calories scale with body weight', () => {
  const light = estimateWorkoutCalories(coreCrusher, 300, { weightKg: 60 })
  const average = estimateWorkoutCalories(coreCrusher, 300, { weightKg: 75 })
  const heavy = estimateWorkoutCalories(coreCrusher, 300, { weightKg: 90 })
  assert.ok(light < average && average < heavy)
  assert.equal(light, 29)
  assert.equal(average, 36)
  assert.equal(heavy, 43)
})

test('profile weight is read from kg or lb and falls back safely', () => {
  assert.equal(weightKgFromProfile({ weight_kg: 82 }), 82)
  assert.equal(weightKgFromProfile({ weight: 180, weight_unit: 'lb' }), 81.6)
  assert.equal(weightKgFromProfile({ weight: 70, weight_unit: 'kg' }), 70)
  assert.equal(weightKgFromProfile({}), DEFAULT_WEIGHT_KG)
  assert.equal(weightKgFromProfile(null), DEFAULT_WEIGHT_KG)
  // Implausible weights are clamped instead of producing absurd burn rates.
  assert.equal(weightKgFromProfile({ weight_kg: 5 }), 30)
  assert.equal(weightKgFromProfile({ weight_kg: 900 }), 200)
})

test('no single minute can exceed the sanity cap', () => {
  const extreme = estimateWorkoutCalories({ type: 'hiit', difficulty: 'hard' }, 600, { weightKg: 200 })
  assert.equal(extreme, 10 * MAX_KCAL_PER_MINUTE)
})

test('difficulty nudges the MET within the activity family', () => {
  const easy = estimateWorkoutCalories({ ...strengthPlan, difficulty: 'beginner' }, 600)
  const moderate = estimateWorkoutCalories({ ...strengthPlan, difficulty: 'intermediate' }, 600)
  const hard = estimateWorkoutCalories({ ...strengthPlan, difficulty: 'advanced' }, 600)
  assert.ok(easy < moderate && moderate < hard)
})

test('profile factors (age/sex/height) adjust calories conservatively', () => {
  const base = estimateWorkoutCalories(strengthPlan, 1800, { profile: { weight_kg: 75 } })
  const male = estimateWorkoutCalories(strengthPlan, 1800, { profile: { weight_kg: 75, sex: 'male', age: 30, height_cm: 180 } })
  const female = estimateWorkoutCalories(strengthPlan, 1800, { profile: { weight_kg: 75, sex: 'female', age: 30, height_cm: 165 } })
  const teen = estimateWorkoutCalories(strengthPlan, 1800, { profile: { weight_kg: 75, sex: 'male', age: 16, height_cm: 175 } })
  assert.ok(male >= base - 5)
  assert.ok(female < male)
  assert.ok(teen <= base)
})

test('a workout without an estimate still gets a MET-based number', () => {
  const workout = { type: 'strength', duration: 10, exercises: [{ duration: 600 }] }
  assert.equal(catalogCalorieEstimate(workout), 82)
  assert.equal(estimateWorkoutCalories(workout, 300), 41)
})

test('planned exercise time is enough when a workout has no duration field', () => {
  const workout = {
    type: 'cardio',
    exercises: [{ duration: 120 }, { duration: 180 }],
  }
  assert.equal(catalogCalorieEstimate(workout), 52)
  assert.equal(estimateWorkoutCalories(workout, 150), 26)
})

test('an old inflated log is capped to a plausible band', () => {
  assert.equal(
    capLoggedCalories(208, 71, { workout_type: 'strength', workout_category: 'core' }),
    11,
  )
})

test('a log already inside the plausible band keeps its value', () => {
  assert.equal(
    capLoggedCalories(180, 1800, { workout_type: 'strength', workout_category: 'core' }),
    180,
  )
})

test('a wearable log slightly above the model is kept', () => {
  // Model is ~76 cal for 10 minutes of strength work at 75 kg; 95 is within
  // the tolerance for heart-rate based logs.
  const model = estimateWorkoutCalories(strengthPlan, 600)
  assert.equal(capLoggedCalories(Math.round(model * 1.2), 600, strengthPlan), Math.round(model * 1.2))
  assert.equal(capLoggedCalories(400, 600, strengthPlan), Math.round(model * 1.4))
})

test('unknown or imported activity types are left alone', () => {
  assert.equal(capLoggedCalories(549, 600, {}), 549)
  assert.equal(capLoggedCalories(900, 3600, { workout_type: 'run' }), 900)
})

test('rest and transitions cost less than work and cannot exceed the session', () => {
  const estimate = restSeconds => estimateWorkoutCalories(strengthPlan, 600, { restSeconds })
  assert.ok(estimate(0) > estimate(300))
  assert.ok(estimate(300) > estimate(600))
  assert.equal(estimate(600), estimate(700))
  // 10 min session, half rest: 7.0 MET work + 1.5 MET rest.
  assert.equal(estimate(300), Math.round((7.0 + 1.5) * 5 * 3.5 * 75 / 200))
})

test('logged personalized estimates survive normalization and retain an absolute cap', () => {
  const value = estimateWorkoutCalories(strengthPlan, 600, { weightKg: 140, restSeconds: 0 })
  const log = { ...strengthPlan, calorie_model: 'met-v1' }
  assert.equal(capLoggedCalories(value, 600, log), value)
  assert.equal(capLoggedCalories(9999, 600, log), 250)
})
