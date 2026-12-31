import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildPrepQuery, normalizePrepMode, normalizeRepsOverrides,
  parsePrepJson, prepareWorkoutExercises, previewMinutes, previewSeconds, previewTiming,
} from './workoutPrep.js'
import { TEMPLATES } from '../data/splits.js'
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

test('prep query retains both targets for in-player mode changes', () => {
  assert.equal(
    buildPrepQuery({ mode: MODE_REPS, durations: [90, 60], reps: [12, 15] }),
    '?durations=%5B90%2C60%5D&mode=reps&reps=%5B12%2C15%5D',
  )
  assert.equal(buildPrepQuery({ mode: MODE_TIME, durations: [90, 60], reps: [12] }), '?durations=%5B90%2C60%5D&mode=time&reps=%5B12%5D')
  assert.equal(parsePrepJson('[12,15]')[1], 15)
  assert.equal(parsePrepJson('{bad json'), null)
})

test('AI previews match the timed player and count each set and break once', () => {
  const exercises = [
    { sets: 4, reps: '12', duration_seconds: null, rest_seconds: 45 },
    { sets: 2, duration_seconds: 45, rest_seconds: 0 },
  ]
  const workout = { estimated_duration: 45, exercises }
  const player = prepareWorkoutExercises(exercises, { mode: 'time' })
  assert.equal(player[0].duration, 36)
  assert.equal(player[1].rest_seconds, 0)
  assert.equal(previewSeconds(workout), 369)
  assert.equal(previewMinutes(workout), 6)
})

test('saved AI workouts use current prep, including zero rests, without changing unsaved drafts', () => {
  const workout = { exercises: [{ sets: 3, reps: '10', rest_seconds: 45 }] }
  const prefs = new Map([
    ['xfit_total_duration_abc', '30'], ['xfit_prep_mode_abc', 'time'],
    ['xfit_sets_abc', '{"0":4}'], ['xfit_rests_abc', '{"0":0}'],
    ['xfit_durations_abc', '{"0":60}'], ['xfit_reps_abc', '{"0":10}'],
  ])
  prefs.getItem = key => prefs.get(key)
  assert.equal(previewMinutes(workout, prefs), 3)
  assert.equal(previewMinutes(workout, prefs, 'abc'), 4)
  prefs.set('xfit_prep_mode_abc', 'reps')
  assert.equal(previewMinutes({ ...workout, id: 'abc' }, prefs), 2)
  assert.equal(previewMinutes(workout, prefs, 'other'), 3)
  prefs.clear()
  prefs.set('xfit_total_duration_abc', '30')
  assert.equal(previewMinutes(workout, prefs, 'abc'), 3)
})

test('split timers are per set, with rest added only between sets', () => {
  const upper = TEMPLATES.upper.exercises
  assert.deepEqual(prepareWorkoutExercises(upper, { mode: MODE_TIME }).map(ex => ex.duration),
    [90, 30, 30, 30, 30, 36, 36])
  const old = { ...upper[1], duration: 210 }
  assert.equal(previewSeconds({ exercises: [old] }), 210)
  assert.equal(prepareWorkoutExercises([old])[0].duration, 30)
  assert.equal(prepareWorkoutExercises([old], { durations: [70] })[0].duration, 70)
  assert.equal(prepareWorkoutExercises([{ ...old, instructions: '' }])[0].duration, 210)
  assert.equal(prepareWorkoutExercises([{ ...old, duration: 80 }])[0].duration, 80)
  const hold = TEMPLATES.lower.exercises.at(-1)
  assert.equal(hold.duration, 40)
  assert.equal(prepareWorkoutExercises([{ ...hold, duration: 180 }])[0].duration, 40)
})

test('calorie previews split work and rest using the saved plan', () => {
  const workout = { id: 'lift', exercises: [{ sets: 3, duration: 60, rest_seconds: 30 }] }
  assert.deepEqual(previewTiming(workout), { seconds: 240, restSeconds: 60 })
  const prefs = { getItem: k => ({ xfit_prep_mode_lift: 'time', xfit_rests_lift: '[15]' })[k] }
  assert.deepEqual(previewTiming(workout, prefs), { seconds: 210, restSeconds: 30 })
})
