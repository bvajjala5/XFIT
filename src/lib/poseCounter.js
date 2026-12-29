// On-device rep detection: landmark geometry + a small hysteresis state machine.
// Pure functions only — MediaPipe is loaded lazily by the camera component.

export const MOVEMENTS = {
  squat: {
    label: 'Squats',
    hint: 'Stand sideways to the camera so hips, knees and ankles stay visible.',
    points: [23, 24, 25, 26, 27, 28],
    cueStart: 'Squat down',
    cueEnd: 'Stand tall',
    read(lm) {
      const left = angleAt(point(lm, 23), point(lm, 25), point(lm, 27))
      const right = angleAt(point(lm, 24), point(lm, 26), point(lm, 28))
      const value = average(left, right)
      // Wider than a textbook squat so body proportions, loose clothing and
      // an angled phone still register a full rep. startAt/endAt re-evaluate
      // the same thresholds against the smoothed value in the state machine.
      return {
        value,
        startAt: (v) => v <= 112, endAt: (v) => v >= 155,
      }
    },
  },
  pushup: {
    label: 'Push-ups',
    hint: 'Prop the phone at a side or slight front angle. Keep one whole arm in view.',
    points: [11, 12, 13, 14, 15, 16],
    cueStart: 'Lower your chest',
    cueEnd: 'Press back up',
    read(lm, side) {
      const arm = visibleArm(lm, side)
      if (!arm) return null
      // The projected elbow may never reach 145° from an oblique view.
      // A lower angle still needs both elbow travel and a chest rise.
      return {
        ...arm,
        points: [arm.side, arm.side + 2, arm.side + 4],
        startAt: v => v <= 116,
        endAt: v => v >= 138 || (v >= 132 && arm.height >= 0.8 * arm.length),
      }
    },
  },
  curl: {
    label: 'Bicep curls',
    hint: 'Face the camera and keep your upper arm still.',
    points: [11, 12, 13, 14, 15, 16],
    cueStart: 'Lower the weight',
    cueEnd: 'Curl up',
    read(lm) {
      const left = angleAt(point(lm, 11), point(lm, 13), point(lm, 15))
      const right = angleAt(point(lm, 12), point(lm, 14), point(lm, 16))
      if (!Number.isFinite(left) || !Number.isFinite(right)) return null
      const value = Math.max(left, right)
      return {
        value,
        startAt: (v) => v >= 145, endAt: (v) => v <= 70,
      }
    },
  },
  press: {
    label: 'Overhead press',
    hint: 'Face slightly sideways so the elbow and wrist stay visible overhead.',
    points: [11, 12, 13, 14, 15, 16, 23, 24],
    cueStart: 'Lower to shoulders',
    cueEnd: 'Press overhead',
    read(lm) {
      const shoulder = averagePoint(point(lm, 11), point(lm, 12))
      const wrist = averagePoint(point(lm, 15), point(lm, 16))
      const value = average(angleAt(lm[11], lm[13], lm[15]), angleAt(lm[12], lm[14], lm[16]))
      const overhead = !!wrist && !!shoulder && wrist.y < shoulder.y - 0.05
      return {
        value,
        end: value >= 145 && overhead,
        startAt: (v) => v <= 100 && !overhead,
        endAt: (v) => v >= 145 && overhead,
      }
    },
  },
  jacks: {
    label: 'Jumping jacks',
    hint: 'Face the camera with your full body in frame.',
    points: [11, 12, 15, 16, 23, 24],
    cueStart: 'Arms down',
    cueEnd: 'Arms up',
    read(lm) {
      const lShoulder = point(lm, 11)
      const rShoulder = point(lm, 12)
      const lWrist = point(lm, 15)
      const rWrist = point(lm, 16)
      const left = lShoulder.y - lWrist.y
      const right = rShoulder.y - rWrist.y
      return {
        value: average(left, right),
        startAt: v => v <= -0.08 && Math.max(left, right) <= -0.08,
        endAt: v => v >= 0.05 && Math.min(left, right) >= 0.05,
      }
    },
  },
}

export const SUPPORTED_MOVEMENTS = Object.keys(MOVEMENTS)

export function movementFromExercise(name = '') {
  const text = String(name).toLowerCase()
  if (/squat|goblet/.test(text)) return 'squat'
  if (/push.?up|press.?up/.test(text)) return 'pushup'
  if (/curl/.test(text)) return 'curl'
  if (/overhead|shoulder press|military press/.test(text)) return 'press'
  if (/jumping jack|jack/.test(text)) return 'jacks'
  return null
}

export function point(landmarks, index) {
  const p = landmarks?.[index]
  return p && Number.isFinite(p.x) && Number.isFinite(p.y) ? p : null
}

export function distance(a, b) {
  if (!a || !b) return null
  return Math.hypot(a.x - b.x, a.y - b.y)
}

/** Interior angle in degrees at point b. */
export function angleAt(a, b, c) {
  if (!a || !b || !c) return null
  const ab = { x: a.x - b.x, y: a.y - b.y }
  const cb = { x: c.x - b.x, y: c.y - b.y }
  const dot = ab.x * cb.x + ab.y * cb.y
  const mag = Math.hypot(ab.x, ab.y) * Math.hypot(cb.x, cb.y)
  if (!mag) return null
  return (Math.acos(Math.min(1, Math.max(-1, dot / mag))) * 180) / Math.PI
}

const average = (...values) => {
  const valid = values.filter((v) => Number.isFinite(v))
  return valid.length ? valid.reduce((a, b) => a + b, 0) / valid.length : null
}

const averagePoint = (a, b) => {
  if (!a || !b) return null
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
}

// Measure the same arm through a push-up. A hidden far elbow should neither
// veto a visible arm nor provide the other half of its rep.
function visibleArm(lm, side) {
  let best = null
  for (const i of [11, 12]) {
    const a = point(lm, i), b = point(lm, i + 2), c = point(lm, i + 4)
    const value = angleAt(a, b, c)
    if (!Number.isFinite(value)) continue
    const confidence = Math.min(a.visibility, b.visibility, c.visibility)
    const length = distance(a, b) + distance(b, c)
    if (!Number.isFinite(confidence) || length < 0.06 || Math.min(distance(a, b), distance(b, c)) < 0.012) continue
    const score = confidence >= 0.55 ? confidence * Math.sqrt(length) : 0
    const arm = { side: i, confidence, score, value, length, height: c.y - a.y }
    if (side === i && confidence >= 0.55) return arm
    if (!best || score > best.score) best = arm
  }
  return best
}

export function confidenceFor(landmarks, movement) {
  const cfg = MOVEMENTS[movement]
  if (!cfg?.points) return 0
  if (movement === 'pushup') return visibleArm(landmarks)?.confidence ?? 0
  const values = cfg.points
    .map((i) => landmarks?.[i]?.visibility)
    .filter((v) => Number.isFinite(v))
  return values.length === cfg.points.length ? average(...values) : 0
}

export function confidenceLabel(confidence) {
  if (confidence >= 0.72) return 'good'
  if (confidence >= 0.5) return 'fair'
  return 'low'
}

export const initialCounter = () => ({
  count: 0, phase: 'ready', lastCountAt: 0, confidence: 0, reliable: false,
  value: null, smoothValue: null, lastRepValue: null,
})

// Preserve completed reps only. Never finish a partial rep across lost tracking,
// a suspended tab, a switched arm, or a large change in the camera framing.
function interrupted(state, reason) {
  const { count, lastCountAt, lastRepValue } = state
  return { ...initialCounter(), count, lastCountAt, lastRepValue, reason }
}

function frameGeometry(lm, movement, signal) {
  const points = (signal.points || MOVEMENTS[movement].points).map(i => lm[i])
  const center = averagePoint(points[0], points[1])
  if (movement === 'pushup') {
    return { points, anchor: points[2], scale: signal.length }
  }
  if (movement === 'jacks') {
    return { points, anchor: center, scale: distance(center, averagePoint(points[4], points[5])) }
  }
  const end = averagePoint(points[4], points[5])
  return {
    points, anchor: movement === 'squat' ? end : center,
    scale: average(...[0, 1].map(i => distance(points[i], points[i + 2]) + distance(points[i + 2], points[i + 4]))),
  }
}

function jumped(prev, next, dt, movement) {
  const size = Math.max(prev.scale, next.scale)
  // Compare both a relatively fixed reference (planted hand/feet or
  // shoulders) and the moving joints. Allow more travel on slower devices.
  const time = Math.min(2, dt / 60)
  const anchorLimit = movement === 'jacks' ? 0.24 : 0.13
  if (distance(prev.anchor, next.anchor) > Math.max(0.035, size * (anchorLimit + time * 0.04))) return true
  if (Math.min(prev.scale, next.scale) < size * 0.74) return true
  const limit = size * ((movement === 'jacks' ? 0.48 : 0.26) + time * 0.19)
  return next.points.some((p, i) => distance(p, prev.points[i]) > limit)
}

const minTravel = { pushup: 34, squat: 46, press: 48, curl: 78, jacks: 0.17 }

export function updateRepCounter(state = initialCounter(), landmarks, movement, options = {}) {
  const cfg = MOVEMENTS[movement]
  if (!cfg?.points || !landmarks?.length) return interrupted(state, 'lost')
  const now = options.now ?? Date.now()
  const dt = now - state.time
  if (state.movement !== movement || dt > 300 || dt <= 0) state = interrupted(state, 'lost')

  // MediaPipe normalizes X and Y by different frame dimensions. Restore
  // square pixels before comparing joint angles or distances.
  const ratio = options.aspectRatio || 1
  const lm = []
  for (const i of cfg.points) {
    const p = point(landmarks, i)
    if (!p || p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1 || !(p.visibility >= 0.35)) continue
    lm[i] = { x: p.x * ratio, y: p.y, visibility: p.visibility }
  }
  const push = movement === 'pushup'
  if (!push && cfg.points.some(i => !lm[i])) return interrupted(state, 'lost')
  const signal = cfg.read(lm, state.side)
  if (!Number.isFinite(signal?.value)) return interrupted(state, 'lost')
  const confidence = signal.confidence ?? confidenceFor(lm, movement)
  if (confidence < (options.minConfidence ?? 0.55)) return interrupted(state, 'lost')
  const frame = frameGeometry(lm, movement, signal)
  if (frame.scale < 0.055) return interrupted(state, 'lost')
  if (state.frame && (state.side !== signal.side || jumped(state.frame, frame, dt, movement)
    || (movement !== 'jacks' && Math.abs(signal.value - state.raw) > Math.min(65, 27 + dt * 0.34)))) {
    return interrupted(state, 'unstable')
  }

  const alpha = state.frame ? Math.min(0.9, 1 - Math.exp(-dt / 47)) : 1
  const value = state.frame ? state.value + alpha * (signal.value - state.value) : signal.value
  const start = signal.startAt(value) && signal.startAt(signal.value)
  const end = signal.endAt(value) && signal.endAt(signal.value)
  const next = {
    ...state, confidence, movement, frame, side: signal.side, time: now, reason: null,
    reliable: true, value, smoothValue: value, raw: signal.value,
    startSince: start ? state.startSince ?? now : null,
    endSince: end ? state.endSince ?? now : null,
  }
  const heldStart = start && now - next.startSince >= 40
  const heldEnd = end && now - next.endSince >= 40

  // For push-ups, establish an extended position and see a descent first.
  // This also protects against acquiring a new pose halfway through a rep.
  if (push && next.top && distance(next.top.wrist, frame.anchor) > Math.max(0.045, next.top.scale * 0.21)) {
    return interrupted(state, 'unstable')
  }
  if (push && heldEnd && next.phase === 'ready') {
    // Track the strongest extension, not the final frame of the descent.
    if (!next.top || value >= next.top.angle || now - next.top.time > 1200) {
      next.top = { height: signal.height, wrist: frame.anchor, scale: frame.scale, angle: value, time: now }
    }
  }
  if (next.phase === 'ready') {
    if (push && !next.top) return next
    if (heldStart && (!push || (now - next.top.time >= 125 &&
      next.top.angle - value >= 24 && next.top.height - signal.height >= next.top.scale * 0.12))) {
      next.phase = 'armed'
      next.armedAt = now
      next.extreme = value
      next.low = signal.height
      next.traversed = false
    }
    return next
  }

  if (start) {
    next.extreme = movement === 'curl' ? Math.max(next.extreme, value) : Math.min(next.extreme, value)
    if (push) next.low = Math.min(next.low, signal.height)
    next.traversed = false
  } else if (!end) {
    next.traversed = true
  }
  if (!heldEnd) return next

  const travel = Math.abs(value - next.extreme)
  const debounce = options.debounceMs ?? (movement === 'jacks' ? 260 : 320)
  const rose = !push || signal.height - next.low >= next.top.scale * 0.14
  // A slow extension can reach the end zone before it has sufficient
  // travel. Keep measuring that same extension until it actually finishes.
  if (travel < minTravel[movement] || !rose) return next
  if (next.traversed && now - next.armedAt >= 150 &&
      (!next.count || now - next.lastCountAt >= debounce)) {
    next.count++
    next.lastCountAt = now
    next.lastRepValue = value
  }
  next.phase = 'ready'
  if (push) next.top = { height: signal.height, wrist: frame.anchor, scale: frame.scale, angle: value, time: now }
  return next
}
