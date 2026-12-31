import test from 'node:test'
import assert from 'node:assert/strict'
import {
  UTTAR_PRO_DAILY_LIMIT,
  UTTAR_PRO_GIFT_DAYS,
  planSummary,
} from './proPlan.js'
import {
  PRO_PLAN_QUERY_ROOT,
  clearOtherProPlanCaches,
  hasNewGiftActivity,
  mergeNotifications,
  saveGiftResponse,
  proPlanQueryKey,
  refreshProPlan,
} from './proPlanRefresh.js'

const NOW = new Date('2026-12-15T12:00:00.000Z')
const UID = 'uid-alice'
const giftDoc = (id) => ({
  id,
  kind: 'uttar_pro',
  tier: 'pro',
  dailyLimit: UTTAR_PRO_DAILY_LIMIT,
  days: UTTAR_PRO_GIFT_DAYS,
})
const giftNotification = (extra = {}) => ({
  id: 'g1',
  type: 'gift',
  giftId: 'g1',
  tier: 'pro',
  dailyLimit: UTTAR_PRO_DAILY_LIMIT,
  days: UTTAR_PRO_GIFT_DAYS,
  title: 'You have been gifted Uttar Pro',
  responded: null,
  respondedAt: null,
  ...extra,
})

function fakeQueryClient() {
  const calls = []
  return {
    calls,
    cancelQueries: async args => { calls.push(['cancel', args]) },
    invalidateQueries: async (args) => { calls.push(['invalidate', args]); return undefined },
    removeQueries: (args) => { calls.push(['remove', args]) },
  }
}

test('a failed gift response stays retryable and a successful write precedes the refetch', async () => {
  const client = fakeQueryClient()
  assert.equal(await saveGiftResponse(client, UID, async () => false), false)
  assert.deepEqual(client.calls, [])
  assert.equal(await saveGiftResponse(client, UID, async () => {
    await Promise.resolve()
    client.calls.push(['written'])
    return true
  }), true)
  assert.deepEqual(client.calls, [
    ['written'], ['cancel', { queryKey: ['pro-plan', UID], exact: true }],
    ['invalidate', { queryKey: ['pro-plan', UID], exact: true }],
    ['invalidate', { queryKey: ['ai-usage', UID] }],
  ])
})

test('only an accepted notification with a matching valid gift can show Pro', () => {
  const accepted = { ...giftNotification(), responded: 'accepted', respondedAt: NOW.toISOString() }
  assert.equal(planSummary([], [accepted], NOW).plan, 'free')
  assert.equal(planSummary([{ ...giftDoc('g1'), dailyLimit: 99999 }], [accepted], NOW).plan, 'free')
  assert.equal(planSummary([giftDoc('g1')], [{ ...accepted, responded: null }], NOW).plan, 'free')
  assert.equal(planSummary([giftDoc('g1')], [{ ...accepted, responded: 'declined' }], NOW).plan, 'free')
  assert.equal(planSummary([giftDoc('g1')], [accepted], NOW).plan, 'pro')
})

test('query keys are uid-scoped and differ per uid', () => {
  const alice = proPlanQueryKey(UID)
  const bob = proPlanQueryKey('uid-bob')
  assert.deepEqual(alice, [PRO_PLAN_QUERY_ROOT, UID])
  assert.notDeepEqual(alice, bob)
  assert.equal(alice[1], UID)
  assert.equal(bob[1], 'uid-bob')
  // Never the bare root key.
  assert.notDeepEqual(alice, [PRO_PLAN_QUERY_ROOT])
  // Missing uid keys to null (query disabled) instead of a shared bucket.
  assert.deepEqual(proPlanQueryKey(null), [PRO_PLAN_QUERY_ROOT, null])
  assert.deepEqual(proPlanQueryKey('  '), [PRO_PLAN_QUERY_ROOT, null])
  assert.deepEqual(proPlanQueryKey(undefined), proPlanQueryKey(null))
})

test('refreshProPlan invalidates only the uid-scoped key and is a no-op without a uid', async () => {
  const client = fakeQueryClient()
  assert.equal(await refreshProPlan(client, UID), true)
  assert.deepEqual(client.calls, [
    ['invalidate', { queryKey: [PRO_PLAN_QUERY_ROOT, UID], exact: true }],
    ['invalidate', { queryKey: ['ai-usage', UID] }],
  ])
  const before = client.calls.length
  assert.equal(await refreshProPlan(client, null), false)
  assert.equal(await refreshProPlan(null, UID), false)
  assert.equal(client.calls.length, before)
})

test('clearOtherProPlanCaches drops every uid except the kept one', () => {
  const client = fakeQueryClient()
  clearOtherProPlanCaches(client, 'uid-bob')
  assert.equal(client.calls.length, 1)
  const [kind, args] = client.calls[0]
  assert.equal(kind, 'remove')
  const predicate = args.predicate
  assert.equal(predicate({ queryKey: ['pro-plan', 'uid-alice'] }), true)
  assert.equal(predicate({ queryKey: ['pro-plan', 'uid-bob'] }), false)
  assert.equal(predicate({ queryKey: ['pro-plan', null] }), true)
  assert.equal(predicate({ queryKey: ['workout-logs', 'uid-alice'] }), false)
  // Sign-out (keep null) clears every uid bucket.
  clearOtherProPlanCaches(client, null)
  assert.equal(client.calls[1][1].predicate({ queryKey: ['pro-plan', 'uid-bob'] }), true)
})

test('hasNewGiftActivity detects new gifts and answers made elsewhere', () => {
  const pending = giftNotification()
  const acceptedElsewhere = { ...pending, responded: 'accepted', respondedAt: NOW.toISOString() }
  assert.equal(hasNewGiftActivity([], [pending]), true)
  assert.equal(hasNewGiftActivity([pending], [pending]), false)
  assert.equal(hasNewGiftActivity([pending], [acceptedElsewhere]), true)
  assert.equal(hasNewGiftActivity([acceptedElsewhere], [acceptedElsewhere]), false)
  assert.equal(hasNewGiftActivity([acceptedElsewhere], [pending]), true)
  // Non-gift notifications alone do not trigger a plan refetch.
  const reminder = { id: 'r1', type: 'reminder', title: 'Workout time' }
  assert.equal(hasNewGiftActivity([], [reminder]), false)
})

test('mergeNotifications uses server answers and drops dismissed entries', () => {
  const local = [{ ...giftNotification(), responded: 'accepted', respondedAt: NOW.toISOString() }]
  const server = [{ ...giftNotification(), responded: null }]
  const merged = mergeNotifications(local, server)
  assert.equal(merged.length, 1)
  assert.equal(merged[0].responded, null)
  assert.equal(merged[0].respondedAt, null)
  const withDismissed = mergeNotifications([{ id: 'r1', type: 'reminder', dismissed: true }], [{ id: 'r1', type: 'reminder', dismissed: true }])
  assert.equal(withDismissed.length, 0)
  const fresh = mergeNotifications([], [giftNotification({ id: 'g2', giftId: 'g2' })])
  assert.equal(fresh.length, 1)
  assert.equal(fresh[0].id, 'g2')
})
