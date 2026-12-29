import test from 'node:test'
import assert from 'node:assert/strict'

function memoryStorage(entries) {
  const map = new Map(Object.entries(entries))
  return {
    get length() { return map.size },
    key(index) { return [...map.keys()][index] ?? null },
    getItem(key) { return map.has(key) ? map.get(key) : null },
    setItem(key, value) { map.set(key, String(value)) },
    removeItem(key) { map.delete(key) },
    has(key) { return map.has(key) },
  }
}

test('deleting local user data clears preferences, preview and applied accent', async () => {
  const previous = {
    localStorage: globalThis.localStorage,
    sessionStorage: globalThis.sessionStorage,
    document: globalThis.document,
  }
  const local = memoryStorage({
    'xfit:user:uid:xfit-accent': 'custom:#e11d48',
    'xfit:user:uid:xfit-theme': 'cosmic',
    'xfit:user:uid2:xfit-accent': 'neutral',
    'xfit_ud_cache_uid2': 'keep',
    'xfit_pending_workout_logs_v1': '[{"uid":"uid"},{"uid":"uid2"}]',
    'xfit_active_session_v1:["uid","a",false]': 'test',
    'xfit-accent': 'custom:#e11d48',
    'xfit-theme': 'cosmic',
    'xfit_ud_cache_uid': '{"full_name":"Test"}',
    'xfit_health_sources': '["apple_health"]',
    'third-party': 'keep',
  })
  const session = memoryStorage({
    'xfit-public-wallpaper': 'cosmic',
    'xfit-seeded': '1',
    'other-session': 'keep',
  })
  const cssProps = new Map()
  const classes = new Set(['theme-cosmic'])
  const meta = { content: '#141414', setAttribute(key, value) { this[key] = value } }
  const root = {
    dataset: { accent: 'custom', theme: 'cosmic', themeMode: 'cosmic' },
    style: {
      setProperty(key, value) { cssProps.set(key, value) },
      removeProperty(key) { cssProps.delete(key) },
    },
    classList: {
      add(...names) { names.forEach((name) => classes.add(name)) },
      remove(...names) { names.forEach((name) => classes.delete(name)) },
    },
  }
  globalThis.localStorage = local
  globalThis.sessionStorage = session
  globalThis.document = {
    documentElement: root,
    querySelector: (selector) => (selector === 'meta[name="theme-color"]' ? meta : null),
  }

  try {
    const { clearUserLocalData } = await import('./cache.js')
    const { getPublicWallpaper } = await import('./publicWallpaper.js')

    clearUserLocalData('uid')

    assert.equal(local.has('xfit:user:uid:xfit-accent'), false)
    assert.equal(local.has('xfit:user:uid:xfit-theme'), false)
    assert.equal(local.has('xfit_active_session_v1:["uid","a",false]'), false)
    assert.equal(local.getItem('xfit:user:uid2:xfit-accent'), 'neutral')
    assert.equal(local.getItem('xfit_ud_cache_uid2'), 'keep')
    assert.deepEqual(JSON.parse(local.getItem('xfit_pending_workout_logs_v1')), [{ uid: 'uid2' }])
    assert.equal(local.has('xfit-accent'), true)
    assert.equal(local.has('xfit_ud_cache_uid'), false)
    assert.equal(local.has('xfit_health_sources'), true)
    assert.equal(local.getItem('xfit-theme'), 'cosmic')
    assert.equal(local.getItem('third-party'), 'keep')
    assert.equal(session.has('xfit-public-wallpaper'), false)
    assert.equal(session.has('xfit-seeded'), true)
    assert.equal(session.getItem('other-session'), 'keep')
    assert.equal(getPublicWallpaper(), 'alabaster')
    assert.equal(root.dataset.accent, 'neutral')
    assert.equal(root.dataset.theme, 'alabaster')
    assert.equal(cssProps.size, 0)
    assert.ok(classes.has('theme-alabaster'))
    assert.ok(!classes.has('theme-cosmic'))
    assert.equal(meta.content, '#ffffff')
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete globalThis[key]
      else globalThis[key] = value
    }
  }
})
