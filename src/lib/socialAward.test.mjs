import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { accountStorage } from './accountStorage.js'
import { localTzOffsetMinutes } from './tzOffset.js'

// Exercise the shipping queue without loading the browser-only Firebase SDK.
test('earned XP comes from the Worker, ordered retries drain even while another request is pending', async () => {
  const source = await readFile(new URL('./socialAward.js', import.meta.url), 'utf8')
  const calls = [], events = [], celebrations = [], store = new Map()
  const auth = { currentUser: { uid: 'alice', getIdToken: async () => 'test' } }
  const window = { addEventListener() {}, dispatchEvent: event => events.push(event.detail) }
  const document = { addEventListener() {} }
  let resolveFirst
  const first = new Promise(resolve => { resolveFirst = resolve })
  const fetch = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) })
    if (calls.length === 1) return first
    return { ok: true, json: async () => ({ awarded: calls.length === 2 ? 0 : 7 }) }
  }
  globalThis.localStorage = { getItem: k => store.get(k), setItem: (k,v) => store.set(k,v), removeItem: k => store.delete(k) }
  try {
    const create = Function('auth','accountStorage','localTzOffsetMinutes','celebrateMilestone','fetch','window','document','CustomEvent',
      source.replace(/^import .*$/gm, '').replaceAll('export ', '').replace('import.meta.env.VITE_AI_PROXY_URL', "'https://test.invalid'")
      + '\nreturn { checkProgressAwards, flushPendingAwards, awardWeeklyChallenge }')
    const api = create(auth, accountStorage, localTzOffsetMinutes, x => celebrations.push(x), fetch, window, document,
      class { constructor(_, options) { this.detail = options.detail } })
    const profile = { id: 'alice', leaderboard_opt_in: true, weekly_challenges: { week: '2026-12-27', ids: ['meals','run'] } }
    const date = '2026-12-30'
    api.checkProgressAwards('alice', date, 'health', profile)
    api.checkProgressAwards('other', date, 'meal', profile)
    assert.equal(store.size, 0)
    api.checkProgressAwards('alice', date, 'meal', profile)
    api.checkProgressAwards('alice', date, 'meal', profile)
    resolveFirst({ ok: false, status: 503, json: async () => ({}) })
    assert.equal((await api.flushPendingAwards()).pending, 2)
    assert.equal(events.length, 0)
    const retry = api.flushPendingAwards()
    void api.awardWeeklyChallenge('checkins', date, 'alice')
    assert.equal((await retry).pending, 0)
    assert.deepEqual(calls.map(c => c.body.challengeId || c.body.kind), ['habits','habits','meals','checkins'])
    assert.ok(calls.every(c => !('xp' in c.body) && !('amount' in c.body)))
    assert.deepEqual(events.map(e => e.xp), [7,7])
    assert.equal(celebrations.length, 2)
    assert.equal(store.size, 0)
  } finally { delete globalThis.localStorage }
})
