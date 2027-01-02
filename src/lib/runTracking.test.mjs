import test from 'node:test'
import assert from 'node:assert/strict'
import { activeSeconds, trackFix, paceFromWindow, splitTimes } from './runTracking.js'

const fix = (m, seconds, accuracy = 5) => ({
  coords: { latitude: 0, longitude: m / 111195, accuracy },
  timestamp: seconds * 1000,
})

test('resume anchors without counting paused travel or using old pace', () => {
  const a = trackFix(null, fix(0, 0), true, 0)
  const b = trackFix(a, fix(30, 10), false, 10)
  assert.ok(Math.abs(paceFromWindow([a, b]) - 5.556) < 0.01)
  assert.equal(trackFix(b, fix(100, 60, 61), true, 10), null)
  const c = trackFix(b, fix(150, 80), true, 10)
  assert.equal(c.meters, 0)
  assert.equal(c.segmentStart, true)
  assert.equal(paceFromWindow([a, b, c]), 0)
  const d = trackFix(c, fix(160, 86), false, 16)
  assert.ok(Math.abs(paceFromWindow([a, b, c, d]) - 10) < 0.01)
  // A tiny move over a long time is stationary GPS drift, not a real pace.
  const e = trackFix(d, fix(170, 160), false, 90)
  assert.equal(e, null)
  // No new point was accepted; the last real movement pace remains computable
  // from accepted points, but the tracker clears stale pace in the UI.
  assert.ok(Math.abs(paceFromWindow([a, b, c, d]) - 10) < 0.01)
})

test('GPS rejects jitter, bad timestamps, inaccurate fixes and impossible speeds', () => {
  const a = trackFix(null, fix(0, 10), true, 0)
  for (const bad of [fix(1, 11), fix(10, 9), fix(4, 10), fix(5, 12, 70),
    fix(20, 11), fix(90, 17), fix(NaN, 15), fix(4, 10.1)]) {
    assert.equal(trackFix(a, bad, false, 5), null)
  }
  assert.ok(trackFix(a, fix(10, 12, 60), false, 2))
})

test('stationary jitter inside accuracy does not accumulate distance', () => {
  const a = trackFix(null, fix(0, 0, 12), true, 0)
  // Phone reports 3-4m wobble while standing still.
  assert.equal(trackFix(a, fix(3, 5, 12), false, 5), null)
  assert.equal(trackFix(a, fix(4, 10, 12), false, 10), null)
  // Real movement should still count.
  const b = trackFix(a, fix(20, 10, 8), false, 10)
  assert.ok(b && b.meters > 0)
})

test('delayed fixes interpolate cumulative splits and preserve residual meters', () => {
  assert.deepEqual(splitTimes(900, 0, 1000, 300, 300), { times: [], remaining: 900 })
  assert.deepEqual(splitTimes(900, 1200, 1000, 300, 660), { times: [330, 630], remaining: 100 })
  assert.deepEqual(splitTimes(1600, 10, 1609.344, 500, 510), { times: [509], remaining: 1610 - 1609.344 })
})

test('active time catches up after a delayed tick and excludes pauses', () => {
  assert.equal(activeSeconds(0, 1000, 15550), 14)
  assert.equal(activeSeconds(14550, null, 55000), 14)
  assert.equal(activeSeconds(14550, 55000, 55600), 15)
})
