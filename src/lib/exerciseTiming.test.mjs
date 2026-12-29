import test from 'node:test'
import assert from 'node:assert/strict'
import {
  elapsedFromTimeLeftInput,
  secondsLeftFromInput,
  normalizeDurationOverrides,
  plannedWorkoutMinutes,
  plannedWorkoutSeconds,
  estimatedRepsSeconds, sessionTargetSeconds,
} from './exerciseTiming.js'

test('typed duration becomes the value shown on the timer', () => {
  assert.equal(secondsLeftFromInput('0:45', 60), 45)
  assert.equal(secondsLeftFromInput(':30', 60), 30)
  assert.equal(secondsLeftFromInput('45s', 60), 45)
  assert.equal(secondsLeftFromInput('1:30', 90), 90)
  // The old behaviour treated the typed value as elapsed time, so a 60-second
  // exercise with "0:45" showed 0:15 left. This guard keeps that bug gone.
  assert.equal(60 - secondsLeftFromInput('0:45', 60), 15)
})

test('typed duration is clamped to the exercise target', () => {
  assert.equal(secondsLeftFromInput('1:30', 60), 60)
  assert.equal(secondsLeftFromInput('2:00', 45), 45)
  assert.equal(secondsLeftFromInput('0', 60), 0)
  assert.equal(secondsLeftFromInput('-5', 60), 0)
})

test('blank or unparseable input keeps the current time left', () => {
  assert.equal(secondsLeftFromInput('', 60, 22), 22)
  assert.equal(secondsLeftFromInput('later', 60, 22), 22)
  assert.equal(secondsLeftFromInput(null, 60, 22), 22)
})

test('typed time left maps to elapsed time without forcing completion', () => {
  // Regression: a bad clamp of [target, target] made every input show 0:00
  // and immediately advanced to the next exercise.
  assert.equal(elapsedFromTimeLeftInput('0:45', 60, 0), 15)
  assert.equal(elapsedFromTimeLeftInput('45', 60, 0), 15)
  assert.equal(elapsedFromTimeLeftInput('0:10', 60, 0), 50)
  assert.ok(elapsedFromTimeLeftInput('0:45', 60, 0) < 60)
})

test('elapsed time from input stays inside the exercise duration', () => {
  assert.equal(elapsedFromTimeLeftInput('2:00', 45, 0), 0)
  assert.equal(elapsedFromTimeLeftInput('0', 60, 0), 60)
  assert.equal(elapsedFromTimeLeftInput('-5', 60, 0), 60)
  assert.equal(elapsedFromTimeLeftInput('', 60, 22), 22)
  assert.equal(elapsedFromTimeLeftInput('later', 60, 22), 22)
})

test('planned minutes come from the exercises, not a stale workout duration', () => {
  const coreCrusher = {
    duration: 25,
    exercises: Array.from({ length: 5 }, () => ({ name: 'Core', duration: 60 })),
  }
  assert.equal(plannedWorkoutSeconds(coreCrusher), 300)
  assert.equal(plannedWorkoutMinutes(coreCrusher), 5)
})

test('explicit slider overrides win, then a saved total, then the exercise sum', () => {
  const workout = { duration: 99, exercises: [{ duration: 60 }, { duration: 60 }] }
  assert.equal(plannedWorkoutSeconds(workout, { durationOverrides: [120] }), 180)
  assert.equal(plannedWorkoutSeconds(workout, { totalOverride: '8' }), 480)
  assert.equal(plannedWorkoutSeconds(workout, { durationOverrides: [120], totalOverride: '8' }), 180)
  assert.equal(plannedWorkoutSeconds({ duration: 12 }, {}), 12)
})

test('workout previews include repeated sets, rests, timer bounds and saved preferences', () => {
  const workout = { exercises: [{ sets: 3, duration: 60 }, { sets: 2, duration: 15, rest_seconds: 0 }] }
  assert.equal(plannedWorkoutSeconds(workout), 300)
  assert.equal(plannedWorkoutSeconds(workout, { durationOverrides: [40] }), 240)
  assert.equal(plannedWorkoutMinutes(workout, { totalOverride: '9' }), 9)
})

test('reps mode estimates include lifting time and short breaks', () => {
  assert.equal(estimatedRepsSeconds({ sets: 3, rest_seconds: 75 }, 10), 120)
  assert.equal(estimatedRepsSeconds({ sets: 2 }, '8-12', 15), 63)
})

test('duration overrides keep their exercise index', () => {
  const fromObject = normalizeDurationOverrides({ 1: 90, 4: 45 })
  assert.deepEqual([...fromObject], [undefined, 90, undefined, undefined, 45])
  const fromArray = normalizeDurationOverrides([60, 0, 120])
  assert.deepEqual([...fromArray], [60, undefined, 120])
  assert.equal(normalizeDurationOverrides(null), null)
})

test('player uses every set target and only breaks between sets, including mixed modes', () => {
  const ex = { mode: 'time', target: 30, setCount: 3, restSeconds: 60, sets: [null, null, null] }
  assert.equal(sessionTargetSeconds([ex]), 210)
  ex.sets[0] = { mode: 'time', target: 30, seconds: 25 }
  assert.equal(sessionTargetSeconds([{ ...ex, mode: 'reps', target: 12 }]), 30 + 2 * 36 + 120)
})
