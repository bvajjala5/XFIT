// Compare like measurements only. Show the best in the most recently logged
// category (e.g. weight rather than repetitions), retaining its original unit.
const units = { kg: ['weight', 1], lbs: ['weight', 0.45359237], sec: ['time', 1], min: ['time', 60], reps: ['reps', 1] }

export function recordMetric(name = '') {
  const distance = name.match(/\b(\d+(?:\.\d+)?)\s*-?\s*(km?|kilomet(?:er|re)s?|mi(?:les?)?|m|met(?:er|re)s?)\b/i)
  if (distance || /\b(?:marathon|sprint|race|triathlon)\b/i.test(name)) {
    const km = distance
      ? Number(distance[1]) * (/^mi/i.test(distance[2]) ? 1.609344 : /^m/i.test(distance[2]) ? 0.001 : 1)
      : /marathon/i.test(name) ? (/half/i.test(name) ? 21.0975 : 42.195) : null
    return { label: 'Finish time', units: ['min', 'sec'], fastest: true, km }
  }
  if (/\b(?:hold|wall[ -]?sit|dead hang|planks?|stretch|isometric)\b/i.test(name) && !/jack|tap|to |up.down|reach/i.test(name)) {
    return { label: 'Duration', units: ['sec', 'min'] }
  }
  if (/\b(?:burpees?|push[ -]?ups?|pull[ -]?ups?|chin[ -]?ups?|dips?|rollouts?|twists?|leg raises?|dragon flags?|crunch(?:es)?|sit[ -]?ups?|jumping jacks?)\b/i.test(name)) {
    return { label: 'Repetitions', units: ['reps', 'lbs', 'kg'] }
  }
  if (/\b(?:run|running|walk|ride|cycling|swim|rower)\b/i.test(name)) {
    return { label: 'Duration', units: ['min', 'sec'] }
  }
  return { label: 'Weight', units: ['lbs', 'kg', 'reps', 'sec', 'min'] }
}

export function recordUnit(name, prior, weightUnit) {
  const options = recordMetric(name).units
  if (options.includes(prior) && !recordMetric(name).fastest) return prior
  return options[0] === 'lbs' && weightUnit === 'kg' ? 'kg' : options[0]
}

export function recordValue(input, unit) {
  const text = String(input).trim()
  if (unit === 'min' && /^\d+:[0-5]\d$/.test(text)) {
    const [minutes, seconds] = text.split(':').map(Number)
    return minutes + seconds / 60
  }
  const value = Number(text)
  return Number.isFinite(value) && value > 0 && (unit !== 'reps' || Number.isInteger(value)) ? value : 0
}

function clock(seconds) {
  const total = Math.round(seconds)
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

export function formatRecord(name, { value, unit }, withPace = false) {
  const metric = recordMetric(name)
  if (!metric.units.includes(unit)) return 'Previous entry · check unit'
  if (units[unit]?.[0] !== 'time') return `${value} ${unit}`
  const seconds = Number(value) * units[unit][1]
  const pace = withPace && metric.km ? ` · ${clock(seconds / metric.km)}/km` : ''
  return clock(seconds) + pace
}

// Use the same unit conversions and ordering as the records list. An older
// equal score wins ties so logging a repeat never announces a new best.
export function isNewBest(exercise, records, candidate) {
  const kind = units[candidate.unit]?.[0]
  if (!kind || !recordMetric(exercise).units.includes(candidate.unit)) return false
  const comparable = records.filter(record => units[record.unit]?.[0] === kind)
  return bestRecord(exercise, [...comparable, candidate]) === candidate
}

export function bestRecord(exercise, records = []) {
  let best = null
  let bestScore = -Infinity
  let category
  const metric = recordMetric(exercise)
  for (const record of records) {
    if (!metric.units.includes(record?.unit)) continue
    const [kind, factor] = units[record.unit] || []
    const value = Number(record.value)
    if (!kind || !Number.isFinite(value) || value <= 0) continue
    category ??= kind
    if (kind !== category) continue
    const score = Number((value * factor).toFixed(6)) * (kind === 'time' && metric.fastest ? -1 : 1)
    if (score > bestScore) {
      best = record
      bestScore = score
    }
  }
  return best
}
