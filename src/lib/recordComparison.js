// Compare like measurements only. Show the best in the most recently logged
// category (e.g. weight rather than repetitions), retaining its original unit.
const units = { kg: ['weight', 1], lbs: ['weight', 0.45359237], sec: ['time', 1], min: ['time', 60], reps: ['reps', 1] }
const races = new Set(['1 Mile Run', '5K Run', '10K Run', '400m Sprint'])

// Use the same unit conversions and ordering as the records list. An older
// equal score wins ties so logging a repeat never announces a new best.
export function isNewBest(exercise, records, candidate) {
  const kind = units[candidate.unit]?.[0]
  if (!kind) return false
  const comparable = records.filter(record => units[record.unit]?.[0] === kind)
  return bestRecord(exercise, [...comparable, candidate]) === candidate
}

export function bestRecord(exercise, records = []) {
  let best = null
  let bestScore = -Infinity
  let category
  for (const record of records) {
    const [kind, factor] = units[record.unit] || []
    const value = Number(record.value)
    if (!kind || !Number.isFinite(value) || value <= 0) continue
    category ??= kind
    if (kind !== category) continue
    const score = value * factor * (kind === 'time' && races.has(exercise) ? -1 : 1)
    if (score > bestScore) {
      best = record
      bestScore = score
    }
  }
  return best
}
