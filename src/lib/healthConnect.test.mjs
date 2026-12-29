import { accountStorage } from './accountStorage.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { HEALTH_SOURCES, HEALTH_CONNECT_PROMPT, getHealthSource, getHealthSourceLabel, normalizeHealthSources, readHealthSources, writeHealthSources, HEALTH_SOURCES_KEY } from './healthConnect.js'

test('health sources stay with the account that selected them', () => {
  const previous = globalThis.localStorage
  globalThis.localStorage = memoryStorage({ [HEALTH_SOURCES_KEY]: '["apple"]' })
  try {
    writeHealthSources(['google'], accountStorage('alice'))
    assert.deepEqual(readHealthSources(accountStorage('bob')), [])
    assert.deepEqual(readHealthSources(accountStorage('alice')), ['google'])
    assert.deepEqual(readHealthSources(), [])
  } finally {
    if (previous === undefined) delete globalThis.localStorage
    else globalThis.localStorage = previous
  }
})

function memoryStorage(seed = {}) {
  const map = new Map(Object.entries(seed));
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)); },
  };
}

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


test('normalizeHealthSources keeps only known sources and dedupes', () => {
  assert.deepEqual(normalizeHealthSources(['google', 'apple', 'google', 'nope']), ['google', 'apple'])
  assert.deepEqual(normalizeHealthSources('apple,google,apple'), ['apple', 'google'])
  assert.deepEqual(normalizeHealthSources(null), [])
})

test('health source choice persists in storage', () => {
  const storage = memoryStorage();
  assert.deepEqual(readHealthSources(storage), [])
  writeHealthSources(['apple', 'google'], storage)
  assert.deepEqual(readHealthSources(storage), ['apple', 'google'])
  assert.equal(storage.getItem(HEALTH_SOURCES_KEY), '["apple","google"]')
})
