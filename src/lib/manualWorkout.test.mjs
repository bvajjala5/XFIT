import test from 'node:test'
import assert from 'node:assert/strict'
import {
  MANUAL_DIFFICULTIES,
  MANUAL_EXERCISE_CATALOG,
  MANUAL_LIMITS,
  MANUAL_TYPES,
  makeManualExercise,
  manualTotalSets,
  manualWorkoutDoc,
  manualWorkoutErrors,
  moveManualExercise,
} from './manualWorkout.js'
import { VITAL_DEMOS, vitalDemoForExercise } from './vitalDemos.js'

test('manual exercise catalog is deduplicated, sorted and has demo metadata', () => {
  assert.ok(MANUAL_EXERCISE_CATALOG.length > 250)
  const names = MANUAL_EXERCISE_CATALOG.map((entry) => entry.name)
  assert.equal(new Set(names).size, names.length)
  const expectedCount = new Set(VITAL_DEMOS.map((entry) => vitalDemoForExercise(entry.name)?.name || entry.name)).size
  assert.equal(names.length, expectedCount)
  assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b, 'en')))
  for (const entry of MANUAL_EXERCISE_CATALOG) {
    assert.equal(vitalDemoForExercise(entry.name)?.name, entry.name)
    assert.ok(entry.poster)
    assert.ok(entry.bodyPartGroup)
  }
})

test('makeManualExercise uses defaults and clamps sets, reps and rest', () => {
  const demo = MANUAL_EXERCISE_CATALOG[0]
  assert.deepEqual(makeManualExercise(demo), {
    name: demo.name,
    sets: 3,
    reps: '10',
    duration_seconds: null,
    rest_seconds: 30,
  })
  const low = makeManualExercise(demo.name, { sets: 0, reps: 0, rest_seconds: -20 })
  assert.equal(low.sets, MANUAL_LIMITS.sets.min)
  assert.equal(low.reps, String(MANUAL_LIMITS.reps.min))
  assert.equal(low.rest_seconds, MANUAL_LIMITS.rest.min)
  const high = makeManualExercise(demo.name, { sets: 999, reps: 999, rest_seconds: 999 })
  assert.equal(high.sets, MANUAL_LIMITS.sets.max)
  assert.equal(high.reps, String(MANUAL_LIMITS.reps.max))
  assert.equal(high.rest_seconds, MANUAL_LIMITS.rest.max)
})

test('moveManualExercise reorders and ignores out-of-bounds moves', () => {
  const list = [{ name: 'a' }, { name: 'b' }, { name: 'c' }]
  assert.deepEqual(moveManualExercise(list, 0, 1).map((item) => item.name), ['b', 'a', 'c'])
  assert.deepEqual(moveManualExercise(list, 2, -1).map((item) => item.name), ['a', 'c', 'b'])
  assert.equal(moveManualExercise(list, 0, -1), list)
  assert.equal(moveManualExercise(list, 2, 1), list)
  assert.equal(moveManualExercise(list, 9, 1), list)
})

test('manualWorkoutDoc sanitizes the draft into a saved custom workout', () => {
  const [first, second] = MANUAL_EXERCISE_CATALOG
  const doc = manualWorkoutDoc({
    name: '  Push Day A  ',
    type: 'hiit',
    difficulty: 'advanced',
    description: '  Chest and triceps  ',
    exercises: [
      makeManualExercise(first, { sets: 4, reps: 8, rest_seconds: 45 }),
      { name: 'Not A Real Exercise', sets: 3, reps: 10 },
      makeManualExercise(first, { sets: 2, reps: 20 }),
      makeManualExercise(second, { sets: 99, reps: 999, rest_seconds: 999 }),
    ],
  })
  assert.equal(doc.name, 'Push Day A')
  assert.equal(doc.title, 'Push Day A')
  assert.equal(doc.source, 'manual')
  assert.equal(doc.type, 'hiit')
  assert.equal(doc.difficulty, 'advanced')
  assert.equal(doc.description, 'Chest and triceps')
  assert.equal(doc.exercises.length, 2)
  assert.equal(doc.exercises[0].name, first.name)
  assert.equal(doc.exercises[0].sets, 4)
  assert.equal(doc.exercises[0].reps, '8')
  assert.equal(doc.exercises[0].rest_seconds, 45)
  assert.equal(doc.exercises[1].sets, MANUAL_LIMITS.sets.max)
  assert.equal(doc.exercises[1].reps, String(MANUAL_LIMITS.reps.max))
  assert.equal(doc.exercises[1].rest_seconds, MANUAL_LIMITS.rest.max)
  assert.ok(doc.duration > 0)
  assert.equal(doc.estimated_duration, doc.duration)
  assert.equal(doc.calories_estimate, doc.duration * 7)
})

test('manualWorkoutDoc defaults unknown type, level and empty drafts', () => {
  const doc = manualWorkoutDoc({ name: 'Quick', type: 'unknown', difficulty: 'unknown', exercises: [] })
  assert.equal(doc.type, 'strength')
  assert.equal(doc.difficulty, 'intermediate')
  assert.equal(doc.duration, 0)
  assert.equal(doc.calories_estimate, 0)
  assert.ok(MANUAL_TYPES.includes('mobility'))
  assert.ok(MANUAL_DIFFICULTIES.includes('beginner'))
})

test('manualWorkoutErrors blocks missing names and empty exercise lists', () => {
  const [first] = MANUAL_EXERCISE_CATALOG
  assert.deepEqual(manualWorkoutErrors({ name: '', exercises: [] }), [
    'Give your workout a name.',
    'Add at least one exercise from the library.',
  ])
  assert.deepEqual(manualWorkoutErrors({
    name: 'Leg Day',
    exercises: [{ name: 'Not A Real Exercise', sets: 3, reps: 10 }],
  }), ['Add at least one exercise from the library.'])
  assert.deepEqual(manualWorkoutErrors({
    name: 'Leg Day',
    exercises: [makeManualExercise(first)],
  }), [])
})

test('manualTotalSets sums clamped working sets', () => {
  assert.equal(manualTotalSets([]), 0)
  assert.equal(manualTotalSets([
    { sets: 3 },
    { sets: 99 },
    { sets: -2 },
    {},
  ]), 3 + MANUAL_LIMITS.sets.max + MANUAL_LIMITS.sets.min + 3)
})
