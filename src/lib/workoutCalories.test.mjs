import test from 'node:test'
import assert from 'node:assert/strict'
import {
  catalogCalorieEstimate,
  estimateWorkoutCalories,
  capLoggedCalories,
  workoutReferenceSeconds,
} from './workoutCalories.js'

const coreCrusher = {
  id: 'core-crusher',
  type: 'strength',
  category: 'core',
  duration: 5,
  calories_estimate: 220,
  exercises: Array.from({ length: 5 }, () => ({ duration: 60 })),
}

test('reference duration uses the catalog length, not the exercise sum', () => {
  const workout = { duration: 30, exercises: [{ duration: 60 }] }
  assert.equal(workoutReferenceSeconds(workout), 1800)
})

test('reference duration falls back to the exercise plan when there is no catalog value', () => {
  const workout = { exercises: [{ duration: 120 }, { duration: 180 }] }
  assert.equal(workoutReferenceSeconds(workout), 300)
})

test('an inflated catalog estimate is clamped to a realistic rate', () => {
  // 220 calories for five minutes of core work is ~44 cal/min. The core band
  // tops out at 8 cal/min, so the displayed estimate becomes 40.
  assert.equal(catalogCalorieEstimate(coreCrusher), 40)
})

test('one minute of a five-minute core workout earns about a fifth of the estimate', () => {
  assert.equal(estimateWorkoutCalories(coreCrusher, 300), 40)
  assert.equal(estimateWorkoutCalories(coreCrusher, 60), 8)
  assert.equal(estimateWorkoutCalories(coreCrusher, 71), 9)
})

test('a shortened plan scales linearly instead of awarding the full amount', () => {
  assert.equal(estimateWorkoutCalories(coreCrusher, 150), 20)
  assert.equal(estimateWorkoutCalories(coreCrusher, 75), 10)
})

test('extra time is capped so a slider cannot produce an unbounded number', () => {
  assert.equal(estimateWorkoutCalories(coreCrusher, 600), 48)
})

test('zero time returns zero calories', () => {
  assert.equal(estimateWorkoutCalories(coreCrusher, 0), 0)
  assert.equal(estimateWorkoutCalories(coreCrusher, -10), 0)
  assert.equal(estimateWorkoutCalories(coreCrusher, null), 0)
})

test('a workout without an estimate falls back to a type-based rate', () => {
  const workout = { type: 'strength', duration: 10, exercises: [{ duration: 600 }] }
  assert.equal(catalogCalorieEstimate(workout), 70)
  assert.equal(estimateWorkoutCalories(workout, 300), 35)
})

test('a custom one-minute workout cannot inherit a huge estimate', () => {
  const workout = {
    type: 'strength',
    duration: 1,
    calories_estimate: 200,
    exercises: [{ duration: 60 }],
  }
  assert.equal(catalogCalorieEstimate(workout), 9)
  assert.equal(estimateWorkoutCalories(workout, 60), 9)
})

test('planned exercise time is enough when a workout has no duration field', () => {
  const workout = {
    type: 'cardio',
    exercises: [{ duration: 120 }, { duration: 180 }],
  }
  assert.equal(catalogCalorieEstimate(workout), 35)
  assert.equal(estimateWorkoutCalories(workout, 150), 18)
})

test('an old inflated log is capped to the plausible band', () => {
  assert.equal(
    capLoggedCalories(208, 71, { workout_type: 'strength', workout_category: 'core' }),
    9,
  )
})

test('a log already inside the plausible band keeps its value', () => {
  assert.equal(
    capLoggedCalories(180, 1800, { workout_type: 'strength', workout_category: 'core' }),
    180,
  )
})

test('unknown or imported activity types are left alone', () => {
  assert.equal(capLoggedCalories(549, 600, {}), 549)
  assert.equal(capLoggedCalories(900, 3600, { workout_type: 'run' }), 900)
})
