import test from 'node:test'
import assert from 'node:assert/strict'
import { checkinReadiness, checkinFacts, checkinAdvice } from './checkinInsight.js'

test('readiness includes stress, sleep, energy, soreness, and pain', () => {
  const calm = checkinReadiness({ sleepHours: 8, sleepFeel: 5, energy: 5, soreness: 1, stress: 1 })
  const tense = checkinReadiness({ sleepHours: 8, sleepFeel: 5, energy: 5, soreness: 1, stress: 5 })
  assert.ok(calm > tense)
  assert.equal(checkinReadiness({}), null)
  assert.ok(checkinReadiness({ energy: 5, jointPain: true }) < checkinReadiness({ energy: 5 }))
})

test('AI facts are buckets without raw answers', () => {
  const facts = checkinFacts({
    score: 42, sleepHours: 5.5, sleepFeel: 2, energy: 2, soreness: 5,
    stress: 5, jointPain: true, food: 'no', hydrationGlasses: 2, waterGoal: 8,
  })
  assert.deepEqual(facts, {
    readinessBand: 'low',
    sleepBand: 'short',
    sleepFeelBand: 'poor',
    energyBand: 'low',
    sorenessBand: 'high',
    stressBand: 'high',
    nutritionBand: 'off-track',
    hydrationBand: 'low',
    jointPain: 'reported',
  })
  assert.ok(!JSON.stringify(facts).includes('5.5'))
  assert.ok(!JSON.stringify(facts).includes('2 glasses'))
})

test('advice calls out stress, low energy, short sleep, and hydration', () => {
  const result = checkinAdvice({
    score: 58, stress: 5, energy: 1, sleepHours: 5,
    hydrationGlasses: 2, waterGoal: 8,
  })
  assert.equal(result.title, 'Keep today steady')
  assert.match(result.body, /stress/i)
  assert.match(result.body, /energy/i)

  const pain = checkinAdvice({ score: 70, jointPain: true, stress: 5 })
  assert.equal(pain.title, 'Go easy on the joints')
  assert.match(pain.body, /joints|hurts/i)

  const ready = checkinAdvice({ score: 80, sleepHours: 8, energy: 5, stress: 1, hydrationGlasses: 8, waterGoal: 8 })
  assert.equal(ready.title, 'Ready to push')
})
