import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { accountStorage } from './accountStorage.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_WALLPAPER,
  THEME_KEY,
  applyResolvedTheme,
  getThemeMode,
  migrateThemeMode,
  msUntilNextThemeChange,
  resolveTheme,
  setThemeMode,
  wallpaperForTime,
} from './theme.js'

// A tiny in-memory stand-in: these tests run in Node with no DOM or browser
// storage, and the helpers must work unchanged in that environment.
function withStorage(run) {
  const previous = globalThis.localStorage
  const store = new Map()
  globalThis.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  }
  try {
    return run(store)
  } finally {
    if (previous === undefined) delete globalThis.localStorage
    else globalThis.localStorage = previous
  }
}

test('legacy theme values migrate but auto is kept as a real mode', () => {
  withStorage((store) => {
    store.set(accountStorage('alice').key(THEME_KEY), 'midnight')
    assert.equal(getThemeMode('alice'), 'cosmic')
    assert.equal(store.get(accountStorage('alice').key(THEME_KEY)), 'cosmic')

    store.set(accountStorage('alice').key(THEME_KEY), 'sunrise')
    assert.equal(getThemeMode('alice'), 'alabaster')
    assert.equal(store.get(accountStorage('alice').key(THEME_KEY)), 'alabaster')

    store.set(accountStorage('alice').key(THEME_KEY), 'auto')
    assert.equal(getThemeMode('alice'), 'auto')
    assert.equal(store.get(accountStorage('alice').key(THEME_KEY)), 'auto')

    store.set(accountStorage('alice').key(THEME_KEY), 'gradient')
    assert.equal(getThemeMode('alice'), 'cosmic')
    assert.equal(store.get(accountStorage('alice').key(THEME_KEY)), 'cosmic')

    store.set(accountStorage('alice').key(THEME_KEY), 'unknown')
    assert.equal(getThemeMode('alice'), DEFAULT_WALLPAPER)
    assert.equal(store.get(accountStorage('alice').key(THEME_KEY)), DEFAULT_WALLPAPER)
  })

  assert.equal(migrateThemeMode('midnight'), 'cosmic')
  assert.equal(migrateThemeMode('sunrise'), 'alabaster')
  assert.equal(migrateThemeMode('auto'), 'auto')
  assert.equal(migrateThemeMode('gradient'), 'cosmic')
  assert.equal(migrateThemeMode('unknown'), 'auto')
})

test('auto resolves to Light by day and Dark at night', () => {
  assert.equal(wallpaperForTime(new Date(2026, 0, 1, 6, 59)), 'cosmic')
  assert.equal(wallpaperForTime(new Date(2026, 0, 1, 7, 0)), 'alabaster')
  assert.equal(wallpaperForTime(new Date(2026, 0, 1, 12, 0)), 'alabaster')
  assert.equal(wallpaperForTime(new Date(2026, 0, 1, 18, 59)), 'alabaster')
  assert.equal(wallpaperForTime(new Date(2026, 0, 1, 19, 0)), 'cosmic')
  assert.equal(wallpaperForTime(new Date(2026, 0, 1, 23, 30)), 'cosmic')

  assert.equal(resolveTheme('auto', new Date(2026, 0, 1, 12, 0)), 'alabaster')
  assert.equal(resolveTheme('auto', new Date(2026, 0, 1, 22, 0)), 'cosmic')
})

test('the auto timer targets the next 7am/7pm boundary', () => {
  const sixAm = new Date(2026, 0, 1, 6, 0, 0)
  assert.equal(msUntilNextThemeChange(sixAm), 60 * 60 * 1000)

  const noon = new Date(2026, 0, 1, 12, 0, 0)
  assert.equal(msUntilNextThemeChange(noon), 7 * 60 * 60 * 1000)

  const eightPm = new Date(2026, 0, 1, 20, 0, 0)
  assert.equal(msUntilNextThemeChange(eightPm), 11 * 60 * 60 * 1000)
})

test('resolveTheme is an identity for static wallpapers', () => {
  assert.equal(resolveTheme('cosmic'), 'cosmic')
  assert.equal(resolveTheme('alabaster'), 'alabaster')
  assert.equal(resolveTheme('gradient'), 'cosmic')
  assert.equal(resolveTheme('midnight'), 'cosmic')
  assert.equal(resolveTheme('sunrise'), 'alabaster')
  assert.equal(resolveTheme(undefined, new Date(2026, 0, 1, 12, 0)), 'alabaster')
  assert.equal(resolveTheme(undefined, new Date(2026, 0, 1, 22, 0)), 'cosmic')
})

test('the boot shell cannot read saved account preferences before authentication', () => {
  const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
  const script = read('../../index.html').match(/<script>([\s\S]*?)<\/script>/)[1]
  assert.doesNotMatch(script, /localStorage|xfit-theme|xfit-accent/)
  assert.match(script, /'data-accent', 'neutral'/)
  const hash = createHash('sha256').update(script).digest('base64')
  assert.ok(read('../../public/_headers').includes(`'sha256-${hash}'`))
})

test('wallpaper and automatic mode are independent across accounts', () => {
  withStorage(store => {
    store.set(THEME_KEY, 'cosmic')
    assert.equal(getThemeMode('alice'), 'auto')
    setThemeMode('cosmic', 'alice')
    assert.equal(getThemeMode('bob'), 'auto')
    setThemeMode('alabaster', 'bob')
    assert.equal(getThemeMode('alice'), 'cosmic')
    assert.equal(getThemeMode('bob'), 'alabaster')
    assert.equal(getThemeMode(null), 'auto')
  })
})

test('setThemeMode persists the chosen mode, including auto', () => {
  withStorage((store) => {
    assert.equal(setThemeMode('alabaster', 'alice'), 'alabaster')
    assert.equal(store.get(accountStorage('alice').key(THEME_KEY)), 'alabaster')
    assert.equal(setThemeMode('midnight', 'alice'), 'cosmic')
    assert.equal(store.get(accountStorage('alice').key(THEME_KEY)), 'cosmic')
    assert.equal(setThemeMode('auto', 'alice', new Date(2026, 0, 1, 22, 0)), 'cosmic')
    assert.equal(store.get(accountStorage('alice').key(THEME_KEY)), 'auto')
    assert.equal(store.has('xfit-gradient-colors'), false)
  })
})

test('applyResolvedTheme is safe to import and call without a DOM', () => {
  assert.equal(applyResolvedTheme('cosmic'), 'cosmic')
  assert.equal(applyResolvedTheme('sunrise'), 'alabaster')
  assert.equal(applyResolvedTheme('auto', new Date(2026, 0, 1, 12, 0)), 'alabaster')
})
