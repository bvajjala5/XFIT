import test from 'node:test'
import assert from 'node:assert/strict'
import {
  MODE_REPS, MODE_TIME, DEFAULT_REST_SECONDS, DEFAULT_TRANSITION_SECONDS, transitionSeconds,
  detectMode, targetFor, createSession, setExerciseMode, adjust,
  parseQuantity, recordSet, nextPosition, sessionProgress, flattenSets,
  saveResume, clearResume, resumeCard, resumeForWorkout, previousSet, workoutSessionKey, persistSession, restoreSession,
  signatureFor, firstIncomplete, setRestSeconds, completedExerciseCount,
} from './workoutTracking.js'
import { normalizeExercise } from './exerciseTiming.js'

const exercises = [
  { name: 'Back Squat', sets: 3, reps: 5, weight: '135 lbs', rest_seconds: 90 },
  { name: 'Plank', duration: 60, interval_seconds: 10 },
  { name: 'Burpees', reps: 15, duration: 45 },
]

test('detectMode respects explicit mode and picks sensible defaults', () => {
  assert.equal(detectMode({ mode: 'time', reps: 10 }), MODE_TIME)
  assert.equal(detectMode({ mode: 'reps', duration: 60 }), MODE_REPS)
  assert.equal(detectMode({ name: 'Back Squat', sets: 4, reps: 8 }), MODE_REPS)
  assert.equal(detectMode({ name: 'Plank', duration: 60 }), MODE_TIME)
  assert.equal(detectMode({ name: 'Burpees', reps: 15, duration: 45 }), MODE_TIME)
  assert.equal(detectMode({ reps: 12 }), MODE_REPS)
  assert.equal(detectMode({ duration: 30 }), MODE_TIME)
})

test('mode is decided before normalizeExercise adds default sets/duration', () => {
  const rawInterval = { name: 'Burpees', reps: 15, duration: 45 }
  const normalizedInterval = normalizeExercise(rawInterval)
  assert.equal(normalizedInterval.sets, 1)
  const interval = createSession([{ ...normalizedInterval, mode: detectMode(rawInterval) }])
  assert.equal(interval.exercises[0].mode, MODE_TIME)
  assert.equal(interval.exercises[0].target, 45)

  const rawStrength = { name: 'Deadlift', sets: 4, reps: 8 }
  const strength = createSession([{ ...normalizeExercise(rawStrength), mode: detectMode(rawStrength) }])
  assert.equal(strength.exercises[0].mode, MODE_REPS)
  assert.equal(strength.exercises[0].target, 8)
})

test('targetFor picks the metric that matches the mode', () => {
  assert.equal(targetFor({ reps: 8, duration: 60 }, MODE_REPS), 8)
  assert.equal(targetFor({ reps: 8, duration: 60 }, MODE_TIME), 60)
  assert.equal(targetFor({}, MODE_REPS), 10)
  assert.equal(targetFor({}, MODE_TIME), 30)
  assert.equal(targetFor({ reps: '8-12' }, MODE_REPS), 8)
  assert.equal(targetFor({ reps: '10 per leg' }, MODE_REPS), 10)
})

test('createSession normalizes sets, targets, rest and intervals without mutating input', () => {
  const snapshot = JSON.stringify(exercises)
  const session = createSession(exercises)
  assert.equal(JSON.stringify(exercises), snapshot)
  assert.equal(session.exercises.length, 3)
  assert.equal(session.exercises[0].mode, MODE_REPS)
  assert.equal(session.exercises[0].setCount, 3)
  assert.equal(session.exercises[0].target, 5)
  assert.equal(session.exercises[0].restSeconds, 90)
  assert.equal(session.exercises[0].weight, '135 lbs')
  assert.equal(session.exercises[1].mode, MODE_TIME)
  assert.equal(session.exercises[1].target, 60)
  assert.equal(session.exercises[1].intervalSeconds, 10)
  assert.equal(session.exercises[1].restSeconds, DEFAULT_REST_SECONDS)
  assert.deepEqual(session.exercises[1].sets, [null])
})

test('exercise transitions default to a 15 second break', () => {
  assert.equal(DEFAULT_TRANSITION_SECONDS, 15)
  assert.equal(transitionSeconds(), 15)
  assert.equal(transitionSeconds(0), 0)
  assert.equal(transitionSeconds(9999), 600)
})

test('setExerciseMode switches the metric and keeps the session immutable', () => {
  const session = createSession(exercises)
  const timed = setExerciseMode(session, 0, MODE_TIME)
  assert.equal(timed.exercises[0].mode, MODE_TIME)
  assert.equal(timed.exercises[0].target, 30)
  assert.notEqual(timed.signature, session.signature)
  assert.equal(session.exercises[0].mode, MODE_REPS)
  assert.equal(setExerciseMode(session, 0, 'bogus'), session)
  assert.equal(setExerciseMode(session, 99, MODE_TIME), session)
  const reps = setExerciseMode(createSession(exercises), 1, MODE_REPS)
  assert.equal(reps.exercises[1].mode, MODE_REPS)
  assert.equal(reps.exercises[1].restSeconds, DEFAULT_REST_SECONDS)
})

test('switching tracking preserves rest, both targets and completed sets', () => {
  for (const rest_seconds of [0, 90]) {
    const start = createSession([{ ...exercises[0], mode: MODE_TIME, duration: 45, rest_seconds }])
    const logged = recordSet(start, 0, 0, { seconds: 45 })
    const counted = setExerciseMode(logged, 0, MODE_REPS)
    assert.equal(counted.exercises[0].target, 5)
    assert.equal(counted.exercises[0].restSeconds, rest_seconds)
    const timed = setExerciseMode(counted, 0, MODE_TIME)
    assert.deepEqual(timed.exercises, logged.exercises)
  }
})

test('adjust clamps to a safe range and rounds', () => {
  assert.equal(adjust(10, 2), 12)
  assert.equal(adjust(1, -5), 0)
  assert.equal(adjust(99, 5, 0, 100), 100)
  assert.equal(adjust('bad', 2, 0, 10), 2)
})

test('parseQuantity handles plain numbers, clock and spelled-out durations', () => {
  assert.equal(parseQuantity('12'), 12)
  assert.equal(parseQuantity('12 reps'), 12)
  assert.equal(parseQuantity('1:30'), 90)
  assert.equal(parseQuantity('2 min 15 sec'), 135)
  assert.equal(parseQuantity('45s'), 45)
  assert.equal(parseQuantity('', 7), 7)
  assert.equal(parseQuantity('nope', 7), 7)
  assert.equal(parseQuantity(-3), 0)
})

test('recordSet stores one record per set, including source and weight', () => {
  const session = createSession(exercises)
  const next = recordSet(session, 0, 0, {
    actual: 5, seconds: 42, weight: '140 lbs', source: 'camera',
    completedAt: '2026-11-23T10:00:00.000Z',
  })
  assert.equal(next.exercises[0].sets[0].actual, 5)
  assert.equal(next.exercises[0].sets[0].weight, '140 lbs')
  assert.equal(next.exercises[0].sets[0].source, 'camera')
  assert.equal(next.exercises[0].sets[0].completedAt, '2026-11-23T10:00:00.000Z')
  assert.equal(next.exercises[0].sets[1], null)
  assert.equal(session.exercises[0].sets[0], null)
  assert.equal(recordSet(session, 99, 0, {}), session)
})

test('nextPosition walks sets, then exercises, then finishes', () => {
  const session = createSession(exercises)
  assert.deepEqual(nextPosition(session, 0, 0), { exIndex: 0, setIndex: 1, done: false })
  assert.deepEqual(nextPosition(session, 0, 2), { exIndex: 1, setIndex: 0, done: false })
  assert.deepEqual(nextPosition(session, 2, 0), { exIndex: 2, setIndex: 0, done: true })
})

test('sessionProgress and flattenSets report completed work only', () => {
  let session = createSession(exercises)
  assert.deepEqual(sessionProgress(session), { done: 0, total: 5, percent: 0 })
  session = recordSet(session, 0, 0, { actual: 5, seconds: 40 })
  session = recordSet(session, 1, 0, { seconds: 60 })
  assert.deepEqual(sessionProgress(session), { done: 2, total: 5, percent: 40 })
  const flat = flattenSets(session)
  assert.equal(flat.length, 2)
  assert.deepEqual(flat[0], {
    exercise: 'Back Squat', set: 1, mode: MODE_REPS, target: 5, reps: 5,
    seconds: null, weight: '135 lbs', source: 'manual',
  })
  assert.equal(flat[1].reps, null)
  assert.equal(flat[1].seconds, 60)
  assert.equal(flat[1].target, 60)
  assert.equal(flat[1].mode, MODE_TIME)
})

test('signatureFor changes when a workout changes', () => {
  assert.equal(signatureFor(exercises), signatureFor(exercises.map((e) => ({ ...e }))))
  assert.notEqual(signatureFor(exercises), signatureFor(exercises.slice(0, 2)))
  assert.notEqual(
    signatureFor(exercises),
    signatureFor(exercises.map((e, i) => (i === 0 ? { ...e, rest_seconds: 45 } : e)))
  )
})

test('firstIncomplete resumes at the next unfinished set', () => {
  let session = createSession(exercises)
  assert.deepEqual(firstIncomplete(session), { exIndex: 0, setIndex: 0, done: false })
  session = recordSet(session, 0, 0, { actual: 5 })
  session = recordSet(session, 0, 1, { actual: 5 })
  assert.deepEqual(firstIncomplete(session), { exIndex: 0, setIndex: 2, done: false })
  session = recordSet(session, 0, 2, { actual: 5 })
  assert.deepEqual(firstIncomplete(session), { exIndex: 1, setIndex: 0, done: false })
  for (let i = 1; i < exercises.length; i += 1) {
    const count = session.exercises[i].setCount
    for (let s = 0; s < count; s += 1) session = recordSet(session, i, s, { actual: 1 })
  }
  assert.deepEqual(firstIncomplete(session), { exIndex: 0, setIndex: 0, done: true })
})

test('setRestSeconds updates one exercise without touching the others', () => {
  const session = createSession(exercises)
  const next = setRestSeconds(session, 0, 75)
  assert.equal(next.exercises[0].restSeconds, 75)
  assert.notEqual(next.signature, session.signature)
  assert.equal(next.exercises[1].restSeconds, DEFAULT_REST_SECONDS)
  assert.equal(session.exercises[0].restSeconds, 90)
  assert.equal(setRestSeconds(session, 0, 9999).exercises[0].restSeconds, 600)
})

test('completedExerciseCount counts exercises, not sets', () => {
  let session = createSession(exercises)
  assert.equal(completedExerciseCount(session), 0)
  session = recordSet(session, 0, 0, { actual: 5 })
  session = recordSet(session, 0, 1, { actual: 5 })
  assert.equal(completedExerciseCount(session), 1)
  session = recordSet(session, 1, 0, { seconds: 60 })
  assert.equal(completedExerciseCount(session), 2)
})

test('changing mode keeps historical set metrics intact', () => {
  let session = createSession(exercises)
  session = recordSet(session, 0, 0, { actual: 5, seconds: 0 })
  const next = setExerciseMode(session, 0, MODE_TIME)
  assert.equal(next.exercises[0].sets[0].mode, MODE_REPS)
  assert.equal(next.exercises[0].sets[0].actual, 5)
  assert.equal(next.exercises[0].sets[0].target, 5)
})

test('an interrupted session belongs to one user and workout, even for identical exercise lists', () => {
  const previous = globalThis.localStorage
  const store = new Map()
  globalThis.localStorage = { getItem: k => store.get(k), setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k) }
  try {
    const key = workoutSessionKey('alice', 'routine', false)
    persistSession(recordSet(createSession(exercises), 0, 0, { actual: 5 }), key)
    assert.equal(firstIncomplete(restoreSession(exercises, key)).setIndex, 1)
    assert.equal(restoreSession(exercises, workoutSessionKey('bob', 'routine', false)), null)
    assert.equal(restoreSession(exercises, workoutSessionKey('alice', 'other', false)), null)
    assert.equal(restoreSession(exercises, workoutSessionKey('alice', 'routine', true)), null)
    assert.equal(restoreSession(exercises.slice(1), key), null)
    const edited = setExerciseMode(setRestSeconds(restoreSession(exercises, key), 0, 75), 1, MODE_REPS)
    persistSession(edited, key)
    const resumed = restoreSession(exercises, key)
    assert.ok(resumed, 'in-session changes must not invalidate the original routine')
    assert.equal(resumed.exercises[0].restSeconds, 75)
    assert.equal(resumed.exercises[1].mode, MODE_REPS)
    assert.equal(firstIncomplete(resumed).setIndex, 1)
    assert.equal(restoreSession(exercises.map(ex => ({ ...ex, rest_seconds: 10 })), key), null)
    const invalid = createSession(exercises)
    invalid.exercises[0].sets = null
    persistSession(invalid, key)
    assert.equal(restoreSession(exercises, key), null)
    persistSession(null, key)
    assert.equal(store.size, 0)
  } finally {
    if (previous === undefined) delete globalThis.localStorage
    else globalThis.localStorage = previous
  }
})

test('resume is account-specific and only shown for partial, recent sessions', () => {
  const key = workoutSessionKey('alice','custom123',true)
  const saved = recordSet(createSession([{name:'Squat', sets:2}]),0,0,{actual:8})
  const pointer = {key,title:'Session',search:'?mode=reps'}
  const storage = { getItem: k => JSON.stringify(k === key ? saved : pointer) }
  saved.savedAt = Date.now()
  assert.equal(resumeCard('bob', storage), null)
  assert.equal(resumeCard('alice', storage).url,'/player/custom/custom123?mode=reps')
  saved.savedAt -= 86400001
  assert.equal(resumeCard('alice', storage),null)
  saved.savedAt = Date.now()
  saved.exercises[0].sets[1] = {actual:6}
  assert.equal(resumeCard('alice', storage),null)
})

test('only the matching workout resumes with its saved player settings', () => {
  for (const custom of [false, true]) {
    const key = workoutSessionKey('alice', 'lift', custom)
    const session = recordSet(createSession([{ name: 'Squat', sets: 2 }]), 0, 0, { actual: 8 })
    session.savedAt = Date.now()
    const search = '?mode=reps&reps=%5B8%5D'
    const pointer = { key, title: 'Strength', search }
    const storage = { getItem: k => JSON.stringify(k === key ? session : pointer) }
    const resume = resumeCard('alice', storage)
    assert.equal(resumeForWorkout(resume, 'lift', custom).url, `/player/${custom ? 'custom/' : ''}lift${search}`)
    assert.equal(resumeForWorkout(resume, 'lift', !custom), null)
    assert.equal(resumeForWorkout(resume, 'different', custom), null)
    assert.equal(resumeForWorkout(resumeCard('bob', storage), 'lift', custom), null)
    session.exercises[0].sets[0] = null
    assert.equal(resumeForWorkout(resumeCard('alice', storage), 'lift', custom), null)
  }
})

test('zero-set checkpoints preserve partial progress without logging or displacing a newer workout', () => {
  const previous = globalThis.localStorage
  const store = new Map()
  globalThis.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k) }
  try {
    const uid = 'alice'
    const current = { key: workoutSessionKey(uid, 'morning', false), title: 'Morning', search: '?mode=time' }
    const later = { key: workoutSessionKey(uid, 'custom 2', true), title: 'Later', search: '?mode=reps' }
    const session = createSession(exercises)
    assert.ok(saveResume(uid, current, session, true))
    assert.deepEqual(resumeCard(uid), { id: 'morning', custom: false, title: 'Morning', done: 0, total: 5, url: '/player/morning?mode=time' })
    session.partial = { exIndex: 0, setIndex: 0, actual: 2 }
    assert.ok(saveResume(uid, current, session))
    const saved = restoreSession(exercises, current.key)
    assert.deepEqual(saved.partial, session.partial)
    assert.deepEqual(flattenSets(saved), [])
    assert.equal(resumeCard('bob'), null)
    assert.ok(saveResume(uid, later, session, true))
    clearResume(uid, current.key)
    assert.equal(saveResume(uid, current, session), false)
    assert.equal(resumeCard(uid).url, '/player/custom/custom%202?mode=reps')
    clearResume(uid, later.key)
    assert.equal(saveResume(uid, later, session), false)
    assert.equal(resumeCard(uid), null)
    assert.ok(restoreSession(exercises, current.key))
    assert.equal(saveResume(uid, current, createSession([]), true), false)
    const complete = recordSet(createSession([{ name: 'Plank' }]), 0, 0, { seconds: 30 })
    assert.equal(saveResume(uid, current, complete, true), false)
    assert.equal(resumeCard(uid), null)
  } finally {
    if (previous === undefined) delete globalThis.localStorage
    else globalThis.localStorage = previous
  }
})

test('last set compares the same exercise, set and tracking mode', () => {
  const logs = [{ sets: [{ exercise: 'Squat', mode: 'reps', set: 1, reps: 8, weight: '20 kg' }] }]
  assert.equal(previousSet(logs, 'Squat','reps',1),'8 reps · 20 kg')
  assert.equal(previousSet(logs, 'Squat','time',1),null)
  assert.equal(previousSet(logs, 'Squat','reps',2),null)
})
