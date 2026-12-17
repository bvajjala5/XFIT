import test from 'node:test'
import assert from 'node:assert/strict'
import {
  FREE_DAILY_AI_LIMIT,
  UTTAR_PRO_DAILY_LIMIT,
  UTTAR_PRO_GIFT_DAYS,
  formatProEndsOn,
  planSummary,
  paidProUntilMs,
} from './proPlan.js'

const NOW = new Date('2026-12-15T12:00:00.000Z')
const gift = (id) => ({
  id,
  kind: 'uttar_pro',
  tier: 'pro',
  dailyLimit: UTTAR_PRO_DAILY_LIMIT,
  days: UTTAR_PRO_GIFT_DAYS,
})
const accepted = (giftId, at) => ({
  id: giftId,
  type: 'gift',
  giftId,
  responded: 'accepted',
  respondedAt: at,
})

test('no gifts means the free plan', () => {
  const summary = planSummary([], [], NOW)
  assert.equal(summary.plan, 'free')
  assert.equal(summary.dailyLimit, FREE_DAILY_AI_LIMIT)
  assert.equal(summary.proUntil, null)
  assert.equal(summary.daysLeft, 0)
})

test('one accepted gift is Pro for 30 days from acceptance', () => {
  const summary = planSummary(
    [gift('g1')],
    [accepted('g1', '2026-12-10T12:00:00.000Z')],
    NOW,
  )
  assert.equal(summary.plan, 'pro')
  assert.equal(summary.dailyLimit, UTTAR_PRO_DAILY_LIMIT)
  assert.equal(summary.proUntil.toISOString(), '2027-01-09T12:00:00.000Z')
  assert.equal(summary.daysLeft, 25)
  assert.equal(formatProEndsOn(summary.proUntil), '9 Jan 2027')
})

test('a second accepted gift stacks on top of the first', () => {
  const summary = planSummary(
    [gift('g1'), gift('g2')],
    [
      accepted('g1', '2026-12-10T12:00:00.000Z'),
      accepted('g2', '2026-12-12T12:00:00.000Z'),
    ],
    NOW,
  )
  assert.equal(summary.plan, 'pro')
  // First gift covers to 9 Jan; the second adds its 30 days after that.
  assert.equal(summary.proUntil.toISOString(), '2027-02-08T12:00:00.000Z')
  assert.equal(summary.daysLeft, 55)
})

test('pending, declined, expired, and forged gifts stay free', () => {
  // Pending (not accepted yet)
  assert.equal(planSummary([gift('g1')], [{ ...accepted('g1', '2026-12-14T12:00:00.000Z'), responded: null }], NOW).plan, 'free')
  // Declined
  assert.equal(planSummary([gift('g1')], [{ ...accepted('g1', '2026-12-14T12:00:00.000Z'), responded: 'declined' }], NOW).plan, 'free')
  // Accepted long ago: coverage already ended
  assert.equal(planSummary([gift('g1')], [accepted('g1', '2026-10-01T12:00:00.000Z')], NOW).plan, 'free')
  // Forged accepted notification with no matching gift record
  assert.equal(planSummary([], [accepted('nope', '2026-12-14T12:00:00.000Z')], NOW).plan, 'free')
  // Gift record with tampered values
  const forged = { ...gift('g1'), dailyLimit: 99999 }
  assert.equal(planSummary([forged], [accepted('g1', '2026-12-14T12:00:00.000Z')], NOW).plan, 'free')
})

test('paid subscription doc grants Pro on its own (mirror of worker)', () => {
  const DAY_MS = 24 * 60 * 60 * 1000
  const NOW_MS = NOW.getTime()
  const expiry = NOW_MS + 12 * DAY_MS
  const sub = { source: 'play_billing', productId: 'uttar_pro_monthly', expiryTimeMs: expiry }
  const summary = planSummary([], [], NOW, sub)
  assert.equal(summary.plan, 'pro')
  assert.equal(summary.viaPaid, true)
  assert.equal(summary.proUntil.getTime(), expiry)
  assert.equal(summary.subscriptionUntil.getTime(), expiry)
  // Expired or forged shapes fall back to free.
  assert.equal(planSummary([], [], NOW, { ...sub, expiryTimeMs: NOW_MS - DAY_MS }).plan, 'free')
  assert.equal(planSummary([], [], NOW, { ...sub, source: 'client' }).plan, 'free')
  assert.equal(paidProUntilMs({ ...sub, expiryTimeMs: NOW_MS + 500 * DAY_MS }, NOW_MS), 0)
})

test('formatProEndsOn renders a stable short date', () => {
  assert.equal(formatProEndsOn(new Date('2026-07-01T23:30:00.000Z')), '1 Jul 2026')
  assert.equal(formatProEndsOn(null), '')
})
