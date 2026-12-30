import test from 'node:test'
import assert from 'node:assert/strict'
import { bestRecord, isNewBest, recordUnit, recordValue, formatRecord } from './recordComparison.js'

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

test('celebrate only first or improved records in the same measurement category', () => {
  const runs = [{ value: 5, unit: 'reps' }, { value: 20, unit: 'min' }]
  assert.equal(isNewBest('5K Run', runs, { value: 1200, unit: 'sec' }), false)
  assert.equal(isNewBest('5K Run', runs, { value: 1300, unit: 'sec' }), false)
  assert.equal(isNewBest('5K Run', runs, { value: 1199, unit: 'sec' }), true)
  assert.equal(isNewBest('Squat', [], { value: 50, unit: 'kg' }), true)
  assert.equal(isNewBest('Squat', [{ value: 50, unit: 'kg' }], { value: 100, unit: 'lbs' }), false)
})

test('race times, pace, holds and strength units stay meaningful across screens', () => {
  const old = { value: 24, unit: 'reps' }
  const run = { value: recordValue('24:30', 'min'), unit: 'min' }
  assert.equal(bestRecord('5K Run', [old, run]), run)
  assert.equal(formatRecord('5K Run', run, true), '24:30 · 4:54/km')
  assert.equal(formatRecord('5 km', { value: 1470, unit: 'sec' }), '24:30')
  assert.equal(recordValue('24:60', 'min'), 0)
  assert.equal(recordValue('1.2', 'reps'), 0)
  assert.equal(recordUnit('Side Plank', 'lbs'), 'sec')
  assert.equal(recordUnit('5K', 'sec'), 'min')
  assert.equal(recordUnit('1 Min Burpees'), 'reps')
  assert.equal(recordUnit('Bench Press', null, 'kg'), 'kg')
  assert.equal(recordUnit('Pull-Up'), 'reps')
  assert.equal(recordUnit('Bench Press', 'lbs', 'kg'), 'lbs')
})
