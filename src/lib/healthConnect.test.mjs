import test from 'node:test'
import assert from 'node:assert/strict'
import { HEALTH_SOURCES, HEALTH_CONNECT_PROMPT, getHealthSource, getHealthSourceLabel } from './healthConnect.js'

test('health sources cover Apple Health and Google Health', () => {
  assert.deepEqual(HEALTH_SOURCES.map((source) => source.key).sort(), ['apple', 'google'])
})

test('health connect prompt names both platforms for XP eligibility', () => {
  assert.match(HEALTH_CONNECT_PROMPT, /Apple Health/)
  assert.match(HEALTH_CONNECT_PROMPT, /Google Health/)
  assert.match(HEALTH_CONNECT_PROMPT, /step-based XP/)
})

test('health source lookups stay honest', () => {
  assert.equal(getHealthSource('apple')?.service, 'HealthKit')
  assert.equal(getHealthSource('google')?.service, 'Health Connect')
  assert.equal(getHealthSource('unknown'), null)
  assert.equal(getHealthSourceLabel('google'), 'Google Health · Health Connect')
})
