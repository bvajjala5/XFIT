import test from 'node:test'
import assert from 'node:assert/strict'
import { bestRecord } from './recordComparison.js'

test('shorter race times and longer holds win after unit conversion', () => {
  const records = [{ value: 2, unit: 'min' }, { value: 95, unit: 'sec' }]
  assert.equal(bestRecord('400m Sprint', records), records[1])
  assert.equal(bestRecord('Plank', records), records[0])
  assert.equal(bestRecord('5K Run', [{ value: 30, unit: 'min' }, { value: 25, unit: 'min' }]).value, 25)
})

test('compare kg and lbs without mixing in reps or invalid values', () => {
  const records = [{ value: 110, unit: 'lbs' }, { value: 200, unit: 'reps' }, { value: 60, unit: 'kg' }]
  assert.equal(bestRecord('Squat', records), records[2])
  assert.equal(bestRecord('Squat', records.slice(1)), records[1])
  assert.equal(bestRecord('Squat', [{ value: -5, unit: 'kg' }, { value: Infinity, unit: 'kg' }]), null)
  assert.equal(bestRecord('Plank'), null)
})
