import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildPrepQuery, normalizePrepMode, normalizeRepsOverrides,
  parsePrepJson, prepareWorkoutExercises,
} from './workoutPrep.js'
import { MODE_REPS, MODE_TIME } from './workoutTracking.js'

const exercises = [
  { name: 'Squats', sets: 3, reps: '8-12', duration: 90, rest_seconds: 75 },
  { name: 'Plank', duration: 60, rest_seconds: 60 },
]

test('reps overrides accept arrays and sparse index maps', () => {
  assert.deepEqual(normalizeRepsOverrides([12, 15]), [12, 15])
  const sparse = normalizeRepsOverrides({ 1: 20 })
  assert.equal(sparse[0], undefined)
  assert.equal(sparse[1], 20)
  assert.deepEqual(normalizeRepsOverrides(['nope', 0]), null)
  assert.equal(normalizePrepMode('reps'), MODE_REPS)
  assert.equal(normalizePrepMode('bogus'), null)
})

test('reps prep applies to every exercise with the first number of a range', () => {
  const prepared = prepareWorkoutExercises(exercises, {
    mode: MODE_REPS,
    reps: [12, 15],
    durations: [90, 60],
  })
  assert.equal(prepared[0].mode, MODE_REPS)
  assert.equal(prepared[0].reps, 12)
  assert.equal(prepared[0].duration, 90)
  // Explicit rest is respected when provided (user can edit rest time).
  assert.equal(prepared[0].rest_seconds, 75)
  assert.equal(prepared[1].mode, MODE_REPS)
  assert.equal(prepared[1].reps, 15)

  const withoutOverrides = prepareWorkoutExercises(exercises, { mode: MODE_REPS })
  assert.equal(withoutOverrides[0].reps, 8)
  assert.equal(withoutOverrides[1].reps, 10)
  // Default reps-mode rest when no rest is specified.
  assert.equal(prepareWorkoutExercises([{ name: 'Push-Up', reps: 10 }], { mode: MODE_REPS })[0].rest_seconds, 15)
})

test('time prep keeps duration sliders and the source mode', () => {
  const prepared = prepareWorkoutExercises(exercises, {
    mode: MODE_TIME,
    durations: [120, 45],
  })
  assert.equal(prepared[0].mode, MODE_TIME)
  assert.equal(prepared[0].duration, 120)
  assert.equal(prepared[1].duration, 45)
  assert.equal(prepared[1].rest_seconds, 60)
})

test('prep query carries reps only in reps mode', () => {
  assert.equal(
    buildPrepQuery({ mode: MODE_REPS, durations: [90, 60], reps: [12, 15] }),
    '?durations=%5B90%2C60%5D&mode=reps&reps=%5B12%2C15%5D',
  )
  assert.equal(buildPrepQuery({ mode: MODE_TIME, durations: [90, 60], reps: [12] }), '?durations=%5B90%2C60%5D&mode=time')
  assert.equal(parsePrepJson('[12,15]')[1], 15)
  assert.equal(parsePrepJson('{bad json'), null)
})
