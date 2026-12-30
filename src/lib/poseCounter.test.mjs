import test from 'node:test'
import assert from 'node:assert/strict'
import {
  MOVEMENTS, SUPPORTED_MOVEMENTS, movementFromExercise, point, distance,
  angleAt, confidenceFor, confidenceLabel, initialCounter, updateRepCounter,
} from './poseCounter.js'

const makeLandmarks = (overrides = {}, visibility = 1) =>
  Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility }))
    .map((p, i) => ({ ...p, ...(overrides[i] || {}) }))

const squatDown = () => makeLandmarks({
  23: { x: 0.4, y: 0.45 }, 25: { x: 0.2, y: 0.65 }, 27: { x: 0.4, y: 0.85 },
  24: { x: 0.6, y: 0.45 }, 26: { x: 0.8, y: 0.65 }, 28: { x: 0.6, y: 0.85 },
})
const squatUp = () => makeLandmarks({
  23: { x: 0.4, y: 0.45 }, 25: { x: 0.4, y: 0.67 }, 27: { x: 0.4, y: 0.88 },
  24: { x: 0.6, y: 0.45 }, 26: { x: 0.6, y: 0.67 }, 28: { x: 0.6, y: 0.88 },
})

test('point and distance handle missing landmarks', () => {
  const lm = makeLandmarks()
  assert.ok(point(lm, 0))
  assert.equal(point(lm, 99), null)
  assert.equal(point([{ x: 'bad', y: 1 }], 0), null)
  assert.equal(distance({ x: 0, y: 0 }, { x: 3, y: 4 }), 5)
  assert.equal(distance(null, { x: 0, y: 0 }), null)
})

test('angleAt measures a right angle and rejects missing points', () => {
  assert.equal(angleAt({ x: 0, y: 1 }, { x: 0, y: 0 }, { x: 1, y: 0 }), 90)
  assert.equal(angleAt(null, { x: 0, y: 0 }, { x: 1, y: 0 }), null)
})

test('confidence uses only the landmarks the movement needs', () => {
  const squatLow = makeLandmarks({}, 0.4)
  squatLow[23].visibility = 0.9
  assert.ok(Math.abs(confidenceFor(squatLow, 'squat') - 0.4833) < 0.001)
  assert.equal(confidenceFor([], 'squat'), 0)
  assert.equal(confidenceFor(squatDown(), 'squat'), 1)
  assert.equal(confidenceLabel(0.8), 'good')
  assert.equal(confidenceLabel(0.6), 'fair')
  assert.equal(confidenceLabel(0.2), 'low')
})

test('movementFromExercise maps supported names', () => {
  assert.equal(movementFromExercise('Back Squat'), 'squat')
  assert.equal(movementFromExercise('Plyo Push-Ups'), 'pushup')
  assert.equal(movementFromExercise('Dumbbell Bicep Curls'), 'curl')
  assert.equal(movementFromExercise('Overhead Press'), 'press')
  assert.equal(movementFromExercise('Jumping Jacks'), 'jacks')
  assert.equal(movementFromExercise('Plank'), null)
  assert.deepEqual(SUPPORTED_MOVEMENTS, ['squat', 'pushup', 'curl', 'press', 'jacks', 'dip', 'pullup', 'hinge', 'raise', 'row', 'pulldown', 'extension', 'bench', 'legExtension', 'legRaise', 'lunge', 'uprightRow'])
  assert.ok(Object.values(MOVEMENTS).every((m) => m.label && m.hint && m.points.length))
})

// Use consecutive frames at camera cadence. A pair of isolated endpoint
// snapshots must no longer count as movement.
const hold = (frame, count = 4) => Array(count).fill(frame)
function sequence(frames, movement = 'pushup', options = {}, state = initialCounter()) {
  let now = state.time ?? 0
  return frames.reduce((s, frame) => updateRepCounter(s, frame, movement,
    { ...options, now: now += options.interval ?? 60 }), state)
}

function between(a, b, n = 9) {
  return Array.from({ length: n }, (_, i) => a.map((p, j) => ({
    ...p,
    x: p.x + (b[j].x - p.x) * (i + 1) / n,
    y: p.y + (b[j].y - p.y) * (i + 1) / n,
  })))
}

const cycle = (a, b) => [...hold(a), ...between(a, b), ...hold(b)]
const squat = cycle(squatDown(), squatUp())
test('a squat requires a sustained bottom and extension through the middle', () => {
  assert.equal(sequence(hold(squatUp()), 'squat').count, 0)
  assert.equal(sequence(hold(squatDown()), 'squat').phase, 'armed')
  assert.equal(sequence(squat, 'squat').count, 1)
  assert.equal(sequence([...squat, ...between(squatUp(), squatDown()), ...squat], 'squat').count, 2)
  assert.equal(sequence([squatDown(), squatUp()], 'squat').count, 0)
})

test('low confidence, unsupported and invalid inputs do not count', () => {
  const low = makeLandmarks({}, 0.2)
  assert.equal(sequence([low], 'squat').reliable, false)
  assert.equal(sequence([low, squatUp()], 'squat').count, 0)
  assert.equal(sequence([squatUp()], 'bogus').count, 0)
  assert.equal(sequence([makeLandmarks()], 'curl').reliable, false)
  assert.equal(sequence([null]).reliable, false)
})

test('debounce prevents double counts without dropping the next valid attempt', () => {
  const round = [...between(squatUp(), squatDown()), ...squat]
  const repeated = [...squat, ...round, ...round]
  assert.equal(sequence(repeated, 'squat', { debounceMs: 2000 }).count, 2)
  assert.equal(sequence(repeated, 'squat').count, 3)
})

function pushPose(angle, { side = 11, aspect = 1, x = 0.48, height, width = 0 } = {}) {
  const rad = angle * Math.PI / 180
  const arm = {
    [side]: { x: x + width / aspect, y: 0.76 - (height ?? 0.37 * Math.sin(rad / 2)) },
    [side + 2]: { x: x + (width / 2 + 0.185 * Math.cos(rad / 2)) / aspect, y: 0.76 - 0.185 * Math.sin(rad / 2) },
    [side + 4]: { x, y: 0.76 },
  }
  return makeLandmarks(arm).map((p, i) => ({ ...p, visibility: arm[i] ? 0.96 : 0.08 }))
}

const angles = [165,165,165,160,148,133,120,104,94,87,88,94,104,118,132,146,158,162,162]
const push = angles.map(a => pushPose(a))
const bottom = push.slice(0, 11)
const finish = push.slice(11)
const armed = sequence(bottom)

test('side views work with either arm visible and the far side occluded', () => {
  assert.equal(armed.phase, 'armed')
  for (const side of [11, 12]) {
    for (const aspectRatio of [9 / 16, 1, 16 / 9]) {
      const frames = angles.map(a => pushPose(a, { side, aspect: aspectRatio }))
      assert.equal(sequence([...frames, ...frames], 'pushup', { aspectRatio }).count, 2)
    }
  }
})

test('front-oblique push-ups with limited projected extension count despite noisy far arm', () => {
  const frames = angles.map((v, i) => {
    const arm = pushPose(Math.min(141, v), { width: 0.035 })
    const far = pushPose(i % 2 ? 32 : 155, { side: 12, x: 0.24 })
    for (const j of [12, 14, 16]) arm[j] = { ...far[j], visibility: 0.62 }
    return arm
  })
  assert.equal(sequence(frames).count, 1)
})

test('a gradual extension can finish beyond the first end-zone frame', () => {
  const slow = [164,164,164,158,145,131,114,108,106,106,106,108,114,121,128,133,134,135,136,142,150,155,155]
  assert.equal(sequence(slow.map(v => pushPose(v))).count, 1)
})

test('partial depth, elbow jitter without chest travel and starting low are insufficient', () => {
  assert.equal(sequence(angles.map(v => pushPose(Math.max(114, Math.min(141, v))))).count, 0)
  assert.equal(sequence(angles.map(v => pushPose(v, { height: 0.31 }))).count, 0)
  assert.equal(sequence([...hold(pushPose(84)), ...finish]).count, 0)
  assert.equal(sequence([...bottom, ...hold(pushPose(160))]).count, 0)
  assert.equal(sequence([...bottom, ...finish.slice(0, -3)]).count, 0)
})

test('camera translation, scale jumps and joint spikes invalidate a pending rep', () => {
  for (const change of [
    p => ({ ...p, x: p.x + 0.19 }),
    p => ({ ...p, x: 0.48 + 0.55 * (p.x - 0.48), y: 0.76 + 0.55 * (p.y - 0.76) }),
    (p, i) => i === 13 ? { ...p, x: p.x - 0.28 } : p,
  ]) {
    const shaken = sequence([bottom.at(-1).map(change)], 'pushup', {}, armed)
    assert.equal(shaken.reason, 'unstable')
    assert.equal(sequence(finish, 'pushup', {}, shaken).count, 0)
  }
  const shaking = Array.from({ length: 25 }, (_, i) =>
    pushPose(155 + (i % 3) * 3, { x: i % 2 ? 0.4 : 0.62 }))
  assert.equal(sequence(shaking).count, 0)
})

test('loss, time gaps, switching sides and out-of-frame joints cannot complete a stale rep', () => {
  for (const invalid of [null, [], makeLandmarks(), pushPose(90, { side: 12 }),
    pushPose(90).map((p, i) => i === 13 ? { ...p, visibility: 0.1 } : p),
    pushPose(90).map((p, i) => i === 15 ? { ...p, y: 1.2 } : p)]) {
    const lost = sequence([invalid], 'pushup', {}, armed)
    assert.equal(lost.reliable, false)
    assert.equal(lost.phase, 'ready')
    assert.equal(sequence(finish, 'pushup', {}, lost).count, 0)
  }
  const delayed = updateRepCounter(armed, pushPose(88), 'pushup', { now: armed.time + 480 })
  assert.equal(sequence(finish, 'pushup', {}, delayed).count, 0)
  assert.equal(sequence([...push, ...bottom, null, ...finish, ...push]).count, 2)
})

test('a full curl, press or jack counts while a sudden endpoint swap does not', () => {
  const pose = (elbowY, wristX, wristY) => makeLandmarks({
    11: { x: 0.4, y: 0.45 }, 12: { x: 0.6, y: 0.45 },
    13: { x: 0.4, y: elbowY }, 14: { x: 0.6, y: elbowY },
    15: { x: 0.4 - wristX, y: wristY }, 16: { x: 0.6 + wristX, y: wristY },
    23: { x: 0.4, y: 0.7 }, 24: { x: 0.6, y: 0.7 },
  })
  const down = pose(0.63, 0, 0.82)
  const up = pose(0.28, 0, 0.1)
  const raised = pose(0.63, 0.13, 0.48)
  const lowered = pose(0.36, 0.17, 0.45)
  for (const [movement, a, b] of [['curl', down, raised], ['press', lowered, up], ['jacks', down, up]]) {
    assert.equal(sequence(cycle(a, b), movement).count, 1, movement)
    assert.equal(sequence([...hold(a), ...hold(b)], movement).count, 0, movement)
  }
})

test('catalog names and slugs match only supported movement variants', () => {
  for (const [name, movement] of [
    ['Dumbbell Seated Lateral Raise', 'raise'], ['bench-dip-on-floor', 'dip'],
    ['Close-Grip Chin-Up', 'pullup'], ['Wide-Grip Pull-Ups', 'pullup'],
    ['dumbbell-romanian-deadlift', 'hinge'], ['Barbell Straight Leg Deadlift', 'hinge'],
    ['Dumbbell Biceps Curl', 'curl'], ['Smith Machine Overhead Press', 'press'],
  ]) assert.equal(movementFromExercise(name), movement, name)
  for (const name of ['Squat hold', 'Lever Lying Leg Curl', 'Wrist Curls', 'Plank Jack',
    'Barbell Lunge', 'Barbell Upright Row', 'Cable Pulldown',
    'Dumbbell One-Arm Lateral Raise', 'Dumbbell Lunge With Biceps Curl', 'Alternating Triceps Extension',
    'Dumbbell Alternating Biceps Curl', 'Squat to Press', 'Single Leg Deadlift', 'Dead Hang', 'Barbell Deadlift', 'Dumbbell Front Raise']) {
    assert.equal(movementFromExercise(name), null, name)
  }
})

function raisePose(degrees) {
  const rad = degrees * Math.PI / 180
  return makeLandmarks({
    11: { x: 0.4, y: 0.3 }, 12: { x: 0.6, y: 0.3 },
    13: { x: 0.4 - 0.19 * Math.sin(rad), y: 0.3 + 0.19 * Math.cos(rad) },
    14: { x: 0.6 + 0.19 * Math.sin(rad), y: 0.3 + 0.19 * Math.cos(rad) },
    23: { x: 0.4, y: 0.62 }, 24: { x: 0.6, y: 0.62 },
  })
}

function hingePose(degrees) {
  const rad = degrees * Math.PI / 180
  return makeLandmarks({
    11: { x: 0.48 + 0.25 * Math.sin(rad), y: 0.50 + 0.25 * Math.cos(rad) },
    23: { x: 0.48, y: 0.50 }, 25: { x: 0.48, y: 0.68 }, 27: { x: 0.48, y: 0.88 },
    12: { visibility: 0.1 },
  })
}

for (const [movement, pose, degrees] of [
  ['dip', angle => pushPose(angle), angles],
  ['pullup', angle => pushPose(angle).map(p => ({ ...p, y: 1 - p.y })), [165,165,165,150,135,118,99,80,64,55,55,55]],
  ['hinge', hingePose, [95,95,95,105,120,135,150,165,172,172,172]],
  ['raise', raisePose, [12,12,12,22,36,48,62,78,90,92,92]],
]) {
  test(movement + ' needs sustained travel, stable framing and continuous tracking', () => {
    const frames = degrees.map(pose)
    const end = frames.at(-1)
    assert.equal(sequence(frames, movement).count, 1)
    assert.equal(sequence([...frames, ...hold(end, 12)], movement).count, 1)
    const again = movement === 'dip' ? frames : [...frames].reverse().concat(frames)
    assert.equal(sequence([...frames, ...again], movement).count, 2)
    assert.equal(sequence([...hold(frames[0]), ...hold(end)], movement).count, 0)
    const mid = movement === 'dip' ? 12 : 5
    for (const lost of [null, frames[mid].map(p => ({ ...p, x: p.x + 0.22 }))]) {
      assert.equal(sequence([...frames.slice(0, mid), lost, ...frames.slice(mid)], movement).count, 0)
    }
    assert.equal(sequence([82,84,83,85,83,84,85,84].map(pose), movement).count, 0)
  })
}

test('one swinging arm does not count as a two-arm lateral raise', () => {
  const frames = cycle(raisePose(10), raisePose(105))
  frames.forEach(lm => { lm[14] = raisePose(10)[14] })
  assert.equal(sequence(frames, 'raise').count, 0)
})

// Project a stable shoulder/hip and rotate only the distal joint.
function jointFrames(movement, start, end) {
  const [a, , b, , c] = MOVEMENTS[movement].points
  return Array.from({ length: 17 }, (_, i) => {
    const rad = (start + (end - start) * Math.max(0, Math.min(1, (i - 3) / 10))) * Math.PI / 180
    const direction = movement === 'pulldown' ? -1 : 1
    return makeLandmarks({
      [a]: { x: 0.34, y: 0.45 }, [b]: { x: 0.52, y: 0.45 },
      [c]: { x: 0.52 - 0.18 * Math.cos(rad), y: 0.45 + direction * 0.18 * Math.sin(rad) },
      [a + 1]: { visibility: 0 },
    })
  })
}

for (const [name, movement, start, end] of [
  ['Dumbbell Bent Over Row', 'row', 170, 75], ['Cable Rear Pulldown', 'pulldown', 170, 72],
  ['Cable Rope Pushdown', 'extension', 85, 166], ['Barbell Bench Press', 'bench', 85, 165],
  ['Lever Leg Extension', 'legExtension', 95, 163], ['Hanging Straight Leg Raise', 'legRaise', 170, 88],
]) {
  test(name + ' requires stable motion across the full range', () => {
    assert.equal(movementFromExercise(name), movement)
    const frames = jointFrames(movement, start, end)
    assert.equal(sequence([...frames, ...hold(frames.at(-1))], movement).count, 1)
    assert.equal(sequence([...frames, ...frames.slice().reverse(), ...frames], movement).count, 2)
    assert.equal(sequence(jointFrames(movement, start, start + 4), movement).count, 0)
    for (const gap of [null, frames[8].map(p => ({ ...p, x: p.x + 0.25 }))]) {
      assert.equal(sequence([...frames.slice(0, 8), gap, ...frames.slice(9)], movement).count, 0)
    }
  })
}

test('lunges and upright rows require both sides, no counts from sudden jumps', () => {
  const low = squatDown()
  low[27].x = 0.32
  low[28].x = 0.68
  const raised = makeLandmarks({
    11: { x: 0.4, y: 0.38 }, 12: { x: 0.6, y: 0.38 },
    13: { x: 0.22, y: 0.35 }, 14: { x: 0.78, y: 0.35 },
    15: { x: 0.38, y: 0.44 }, 16: { x: 0.62, y: 0.44 },
  })
  const lowered = makeLandmarks({
    11: { x: 0.4, y: 0.38 }, 12: { x: 0.6, y: 0.38 },
    13: { x: 0.4, y: 0.56 }, 14: { x: 0.6, y: 0.56 },
    15: { x: 0.4, y: 0.74 }, 16: { x: 0.6, y: 0.74 },
  })
  for (const [name, start, end] of [['Forward Lunge', low, squatUp()], ['Dumbbell Upright Row', lowered, raised]]) {
    const movement = movementFromExercise(name)
    assert.equal(sequence(cycle(start, end), movement).count, 1, name)
    assert.equal(sequence([...hold(start), ...hold(end)], movement).count, 0)
    const occluded = cycle(start, end).map(lm => lm.map((p, i) => i % 2 ? p : { ...p, visibility: 0 }))
    assert.equal(sequence(occluded, movement).count, 0)
  }
})
