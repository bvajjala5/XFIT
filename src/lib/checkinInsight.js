// Pure daily check-in logic. Uttar AI only receives buckets from these
// helpers, never the exact answers or raw health values.

// 0-100, only from the answers the user actually gave. Higher = ready for a
// harder session.
export function checkinReadiness({ sleepHours, sleepFeel, energy, soreness, jointPain, stress }) {
  const parts = []
  if (sleepHours != null) parts.push(Math.min(sleepHours / 8, 1) * 100)
  if (sleepFeel) parts.push(((sleepFeel - 1) / 4) * 100)
  if (energy) parts.push(((energy - 1) / 4) * 100)
  if (soreness) parts.push(((5 - soreness) / 4) * 100)
  if (stress) parts.push(((5 - stress) / 4) * 100)
  if (!parts.length) return null
  let score = parts.reduce((a, b) => a + b, 0) / parts.length
  if (jointPain) score -= 15
  return Math.round(Math.max(0, Math.min(100, score)))
}

export function checkinFacts(data) {
  const {
    score, sleepHours, sleepFeel, energy, soreness, stress,
    jointPain, food, hydrationGlasses, waterGoal,
  } = data || {}
  const band = (n, low, high) => n == null ? 'not-given' : n <= low ? 'low' : n >= high ? 'high' : 'steady'
  const goal = waterGoal || 8
  return {
    readinessBand: band(score, 50, 75),
    sleepBand: sleepHours == null ? 'not-given' : sleepHours < 6 ? 'short' : sleepHours >= 8 ? 'enough' : 'some',
    sleepFeelBand: sleepFeel == null ? 'not-given' : sleepFeel <= 2 ? 'poor' : sleepFeel >= 4 ? 'good' : 'okay',
    energyBand: band(energy, 2, 4),
    sorenessBand: soreness == null ? 'not-given' : soreness >= 4 ? 'high' : soreness >= 2 ? 'some' : 'none',
    stressBand: stress == null ? 'not-given' : stress >= 4 ? 'high' : stress >= 2 ? 'some' : 'low',
    nutritionBand: !food ? 'not-given' : food === 'yes' ? 'on-track' : food === 'partly' ? 'partly' : 'off-track',
    hydrationBand: hydrationGlasses == null ? 'not-given' : hydrationGlasses >= goal ? 'enough' : hydrationGlasses >= goal / 2 ? 'some' : 'low',
    jointPain: jointPain ? 'reported' : 'none',
  }
}

export function checkinAdvice(data) {
  const {
    score, sleepHours, sleepFeel, energy, soreness, stress,
    jointPain, food, hydrationGlasses, waterGoal,
  } = data || {}
  const notes = []
  if (jointPain) notes.push('Skip anything that hurts and favor mobility.')
  if (stress >= 4) notes.push('Stress is high, so keep today steady.')
  if (energy && energy <= 2) notes.push('Energy is low, so start gently.')
  if (sleepHours != null && sleepHours < 6) notes.push('Sleep was short, so keep it light.')
  else if (sleepFeel && sleepFeel <= 2) notes.push('Sleep felt rough, so ease in.')
  if (soreness >= 4) notes.push('Soreness is high; recovery first.')
  if (hydrationGlasses != null && hydrationGlasses < Math.max(1, (waterGoal || 8) / 2)) notes.push('Hydration is low; drink some water.')
  if (food === 'no') notes.push('Nutrition was off track; aim for a balanced meal.')

  let title
  if (jointPain) title = 'Go easy on the joints'
  else if (stress >= 4) title = 'Keep today steady'
  else if (energy && energy <= 2) title = 'Start gentle'
  else if (score != null && score < 50) title = 'Take it easier'
  else if ((sleepHours != null && sleepHours < 6) || (sleepFeel && sleepFeel <= 2) || soreness >= 4) title = 'Prioritize recovery'
  else if (score != null && score >= 75) title = 'Ready to push'
  else title = 'Good to train'

  let body
  if (notes.length) body = notes.slice(0, 2).join(' ')
  else if (score == null) body = 'Have a great day.'
  else if (score >= 75) body = 'You’re well recovered. A good day for a hard session.'
  else body = 'Solid base. Train as planned and listen to your body.'
  return { title, body }
}
