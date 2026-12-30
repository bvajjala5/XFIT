// On-device rep detection: landmark geometry + a small hysteresis state machine.
// Pure functions only — MediaPipe is loaded lazily by the camera component.

// For exercises with a planted shoulder or hip, track one visible chain
// throughout the rep. The moving wrist/ankle must never be the shake anchor.
function jointMovement({ joints = [11, 13, 15], start, end, valid = () => true, ...config }) {
  const decreasing = start > end
  return {
    ...config, singleSide: true, decreasing,
    points: joints.flatMap(i => [i, i + 1]),
    read(lm, side) {
      const chain = visibleChain(lm, side, joints, config.preferLength)
      if (!chain) return null
      const [a, b, c] = chain.points.map(i => lm[i])
      if (!valid(a, b, c, chain.length)) return null
      return {
        ...chain, anchor: a, height: null,
        startAt: v => decreasing ? v >= start : v <= start,
        endAt: v => decreasing ? v <= end : v >= end,
      }
    },
  }
}

export const MOVEMENTS = {
  squat: {
    matches: /^(?:(?:barbell|dumbbell|kettlebell|smith machine|band|weighted) )?(?:bodyweight |body weight |back |front |goblet |sumo |full |supported deep |bench |air |clean grip front |overhead )?squats?$/,
    minTravel: 46,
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
    matches: /^(?:(?:standard|classic|regular|wide|wide grip|close grip|diamond|kneeling|knee|incline|decline|deep|plyo|plyometric|single arm|modified|normal) )?(?:push|press) ?ups?(?: on (?:knees|bench))?$/,
    minTravel: 34,
    label: 'Push-ups',
    requireDescent: true,
    singleSide: true,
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
        startAt: v => v <= 116,
        endAt: v => v >= 138 || (v >= 132 && arm.height >= 0.8 * arm.length),
      }
    },
  },
  curl: {
    matches: /^(?:(?:barbell|dumbbell|plate|smith machine|cable|ez bar) )?(?:standing |seated |incline )?(?:rope |close grip |hammer |biceps? |reverse |preacher |reverse preacher |drag |waiter )?curls?$/,
    minTravel: 78,
    label: 'Bicep curls',
    decreasing: true,
    hint: 'Keep both elbows in view and curl both arms together.',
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
    matches: /^(?:(?:barbell|dumbbell|smith machine|smith|kettlebell) )?(?:seated |standing )?(?:overhead|shoulder|military|neutral grip) press(?:es)?$/,
    minTravel: 48,
    label: 'Overhead press',
    hint: 'Keep both shoulders, elbows and wrists in view overhead.',
    points: [11, 12, 13, 14, 15, 16],
    cueStart: 'Lower to shoulders',
    cueEnd: 'Press overhead',
    read(lm) {
      const shoulder = averagePoint(point(lm, 11), point(lm, 12))
      const wrist = averagePoint(point(lm, 15), point(lm, 16))
      const value = average(angleAt(lm[11], lm[13], lm[15]), angleAt(lm[12], lm[14], lm[16]))
      const overhead = wrist.y < shoulder.y - 0.12
      return {
        value,
        startAt: (v) => v <= 105 && wrist.y >= shoulder.y - 0.2,
        endAt: (v) => v >= 145 && overhead,
      }
    },
  },
  jacks: {
    matches: /^jumping jacks?$/,
    minTravel: 0.17,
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
  dip: {
    matches: /^(?:weighted |assisted kneeling )?(?:bench |triceps? |chest |parallel bar |straight bar chest )?dips?(?: on floor)?$/,
    label: 'Dips',
    requireDescent: true,
    hint: 'Use a side view with your shoulder, elbow and planted hand visible.',
    points: [11, 12, 13, 14, 15, 16],
    singleSide: true,
    minTravel: 40,
    cueStart: 'Lower with control',
    cueEnd: 'Press back up',
    read(lm, side) {
      const arm = visibleArm(lm, side)
      if (!arm) return null
      return {
        ...arm,
        startAt: v => v <= 118,
        endAt: v => v >= 148 && arm.height > 0.7 * arm.length,
      }
    },
  },
  pullup: {
    matches: /^(?:lever )?(?:weighted |assisted )?(?:standing |wide grip |close grip |neutral grip |close grip neutral )?(?:pull|chin) ?ups?$/,
    label: 'Pull-ups and chin-ups',
    hint: 'Keep your hands, elbows and shoulders in view from the front or slightly to one side.',
    points: [11, 12, 13, 14, 15, 16],
    singleSide: true,
    decreasing: true,
    minTravel: 55,
    cueStart: 'Start with arms extended overhead',
    cueEnd: 'Pull up toward the bar',
    read(lm, side) {
      const arm = visibleArm(lm, side)
      if (!arm) return null
      return {
        ...arm,
        startAt: v => v >= 145 && arm.height < -0.65 * arm.length,
        endAt: v => v <= 90 && arm.height > -0.62 * arm.length,
      }
    },
  },
  hinge: {
    matches: /^(?:(?:barbell|dumbbell|kettlebell) )?(?:(?:romanian|straight leg|stiff leg) dead ?lifts?|rdls?)$/,
    label: 'Romanian and straight-leg deadlifts',
    singleSide: true,
    hint: 'Stand sideways with your shoulder, hip, knee and foot in frame.',
    points: [11, 12, 23, 24, 25, 26, 27, 28],
    minTravel: 44,
    cueStart: 'Hinge at the hips',
    cueEnd: 'Return to standing',
    read(lm, side) {
      const leg = visibleChain(lm, side, [11, 23, 25, 27])
      if (!leg) return null
      const [shoulder, hip, knee, ankle] = leg.points.map(i => lm[i])
      if (hip.y >= ankle.y || shoulder.y > hip.y + leg.length * 0.25) return null
      return {
        ...leg, height: ankle.y - shoulder.y,
        startAt: v => v <= 110,
        endAt: v => v >= 148 && angleAt(hip, knee, ankle) >= 145,
      }
    },
  },
  raise: {
    matches: /^(?:dumbbell )?(?:seated |standing )?(?:two arm )?(?:lateral|side) raises?$/,
    label: 'Two-arm raises',
    hint: 'Face forward. Keep both shoulders, elbows and hips in view.',
    points: [11, 12, 13, 14, 23, 24],
    minTravel: 48,
    cueStart: 'Lower both arms to your sides',
    cueEnd: 'Lift both elbows toward shoulder level',
    read(lm) {
      const angles = [11, 12].map(i => angleAt(lm[i + 12], lm[i], lm[i + 2]))
      if (!angles.every(Number.isFinite)) return null
      return {
        value: average(...angles),
        confidence: Math.min(...this.points.map(i => lm[i].visibility)),
        startAt: v => v <= 32 && Math.max(...angles) <= 38,
        endAt: v => v >= 74 && Math.min(...angles) >= 64,
      }
    },
  },
  row: jointMovement({
    matches: /^(?:(?:dumbbell|barbell|smith|cable|kettlebell) )?(?:(?:one arm|single arm|rope) )?(?:bent over|seated|incline|lying rear delt) (?:one arm )?rows?$/,
    label: 'Rows', anchorTravel: 0.30, start: 145, end: 95, minTravel: 54,
    hint: 'Show your working side. Keep your shoulder, elbow and wrist visible and your torso still.',
    cueStart: 'Reach out', cueEnd: 'Draw your elbow back',
  }),
  pulldown: jointMovement({
    matches: /^(?:cable |lever |machine )?(?:(?:wide|close|neutral) grip )?(?:lat |rear )pull ?downs?$/,
    label: 'Pulldowns', start: 146, end: 98, minTravel: 54,
    valid: (a, b, c) => c.y < b.y,
    hint: 'Face the camera. Keep the bar, elbows and shoulders in frame.',
    cueStart: 'Reach up', cueEnd: 'Pull the elbows down',
  }),
  extension: jointMovement({
    matches: /^(?:(?:barbell|dumbbell|cable|ez bar) )?(?:(?:seated|standing|rope|overhead|one arm|two arm|triceps?) )*(?:triceps? extensions?|push ?downs?|skull crushers?)$/,
    label: 'Triceps extensions', start: 116, end: 149, minTravel: 48,
    hint: 'Turn sideways with your working arm closest to the camera. Keep your upper arm still.',
    cueStart: 'Bend your elbow', cueEnd: 'Extend your arm',
  }),
  bench: jointMovement({
    matches: /^(?:(?:barbell|dumbbell|smith|smith machine) )?(?:(?:close grip|wide grip|flat) )?bench press(?:es)?$/,
    label: 'Bench presses', preferLength: true, start: 108, end: 146, minTravel: 49,
    hint: 'Place the camera beside you at bench height. Show the full path of your near arm.',
    cueStart: 'Lower with control', cueEnd: 'Press away',
  }),
  legExtension: jointMovement({
    matches: /^(?:lever |machine |seated )?(?:seated )?leg extensions?$/,
    label: 'Leg extensions', joints: [23, 25, 27], start: 114, end: 151, minTravel: 44,
    hint: 'Place the phone to your side. Keep your hip, knee and ankle visible.',
    cueStart: 'Bend the knee', cueEnd: 'Straighten the leg',
  }),
  legRaise: jointMovement({
    matches: /^(?:weighted )?hanging (?:straight )?leg raises?$/,
    label: 'Straight leg raises', joints: [11, 23, 25], start: 150, end: 104, minTravel: 52,
    hint: 'Turn sideways and show your shoulder, hip and knee. Keep your torso still.',
    cueStart: 'Lower your legs', cueEnd: 'Raise your legs',
  }),
  lunge: {
    matches: /^(?:(?:dumbbell|smith machine|bodyweight) )?(?:forward |rear |reverse |stationary )?lunges?(?: v 2)?$/,
    label: 'Lunges', points: [23, 24, 25, 26, 27, 28], minTravel: 44,
    hint: 'Stand sideways at a slight angle. Keep both hips, knees and feet in view.',
    cueStart: 'Lower into a lunge', cueEnd: 'Return to standing',
    read(lm) {
      const angles = [23, 24].map(i => angleAt(lm[i], lm[i + 2], lm[i + 4]))
      const value = Math.max(...angles)
      const spread = Math.abs(lm[27].x - lm[28].x)
      return { value, startAt: v => v <= 126 && Math.min(...angles) <= 109 && spread > 0.09,
        endAt: v => v >= 152 && Math.min(...angles) > 143 }
    },
  },
  uprightRow: {
    matches: /^(?:dumbbell |cable )?(?:wide grip )?upright rows?(?: v \d)?$/,
    label: 'Upright rows', points: [11, 12, 13, 14, 15, 16], minTravel: 72, decreasing: true,
    hint: 'Face the camera. Keep both elbows, shoulders and hands visible.',
    cueStart: 'Lower your hands', cueEnd: 'Lift your elbows',
    read(lm) {
      const angles = [11, 12].map(i => angleAt(lm[i], lm[i + 2], lm[i + 4]))
      const lifted = [11, 12].every(i => lm[i + 2].y <= lm[i].y + 0.05)
      return { value: Math.max(...angles), startAt: v => v >= 146 && Math.min(...angles) > 138,
        endAt: v => v <= 79 && lifted }
    },
  },
}

export const SUPPORTED_MOVEMENTS = Object.keys(MOVEMENTS)

// Match complete names and slugs. A wrist curl, squat hold or squat-to-press
// must not inherit a counter just because it contains a familiar word.
export function movementFromExercise(name = '') {
  const text = String(name).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
  return SUPPORTED_MOVEMENTS.find(key => MOVEMENTS[key].matches.test(text)) ?? null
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
  return visibleChain(lm, side, [11, 13, 15])
}

function visibleChain(lm, side, indices, preferLength = false) {
  let best = null
  for (const i of [11, 12]) {
    const points = indices.map(index => index + i - 11)
    const joints = points.map(index => point(lm, index))
    if (!joints.every(Boolean)) continue
    const [a, b, c] = joints
    const value = angleAt(a, b, c)
    if (!Number.isFinite(value)) continue
    const confidence = Math.min(...joints.map(joint => joint.visibility))
    const length = distance(a, b) + distance(b, c)
    if (!Number.isFinite(confidence) || length < 0.06 || Math.min(distance(a, b), distance(b, c)) < 0.012) continue
    const score = confidence >= 0.55 ? (preferLength ? length : confidence * Math.sqrt(length)) : 0
    const chain = { points, side: i, confidence, score, value, length, height: c.y - a.y }
    if (side === i && confidence >= 0.55) return chain
    if (!best || score > best.score) best = chain
  }
  return best
}

export function confidenceFor(landmarks, movement) {
  const cfg = MOVEMENTS[movement]
  if (!cfg?.points) return 0
  if (cfg.singleSide) return cfg.read(landmarks)?.confidence ?? 0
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
  if (signal.points) {
    return { points, anchor: signal.anchor ?? points.at(-1), scale: signal.length }
  }
  if (movement === 'jacks' || movement === 'raise') {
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
  const push = cfg.requireDescent
  if (!cfg.singleSide && cfg.points.some(i => !lm[i])) return interrupted(state, 'lost')
  const signal = cfg.read(lm, movement === 'hinge' && state.phase === 'ready' ? undefined : state.side)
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

  // For push-ups and dips, establish an extended position and see a descent first.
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
      next.origin = frame.anchor
      next.scale = frame.scale
      next.traversed = false
    }
    return next
  }

  if (cfg.singleSide && distance(next.origin, frame.anchor) > next.scale * (cfg.anchorTravel ?? 0.22)) {
    return interrupted(state, 'unstable')
  }
  if (start) {
    next.extreme = cfg.decreasing ? Math.max(next.extreme, value) : Math.min(next.extreme, value)
    if (signal.height != null) next.low = Math.min(next.low, signal.height)
    next.traversed = false
  } else if (!end) {
    next.traversed = true
  }
  if (!heldEnd) return next

  const travel = Math.abs(value - next.extreme)
  const debounce = options.debounceMs ?? (movement === 'jacks' ? 260 : 320)
  const rose = signal.height == null || signal.height - next.low >= next.scale * 0.14
  // A slow extension can reach the end zone before it has sufficient
  // travel. Keep measuring that same extension until it actually finishes.
  if (travel < cfg.minTravel || !rose) return next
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
