import { accountStorage, weightUnit } from './accountStorage.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  ACCENT_KEY,
  DEFAULT_ACCENT,
  DEFAULT_CUSTOM_COLOR,
  applyAccent,
  customAccentVars,
  customColor,
  getAccent,
  hexToHsl,
  isCustomAccent,
  migrateAccent,
  normalizeHex,
  setAccent,
  setCustomColor,
} from './accent.js'

function withStorage(saved, run) {
  const original = globalThis.localStorage
  const values = new Map(saved === null ? [] : [[accountStorage('alice').key(ACCENT_KEY), saved]])
  globalThis.localStorage = {
    getItem: (key) => (values.has(key) ? values.get(key) : null),
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  }
  try {
    return { ...run(values), saved: values.get(accountStorage('alice').key(ACCENT_KEY)) ?? null }
  } finally {
    if (original === undefined) delete globalThis.localStorage
    else globalThis.localStorage = original
  }
}

test('only neutral ink and custom colours are accepted', () => {
  assert.equal(migrateAccent('neutral'), 'neutral')
  assert.equal(migrateAccent('custom:#abc123'), 'custom:#abc123')
  assert.equal(migrateAccent('custom:#ABC'), 'custom:#aabbcc')
  assert.equal(migrateAccent('custom:nope'), DEFAULT_ACCENT)
  // Blueprint users move to the same blue as a custom colour.
  assert.equal(migrateAccent('blueprint'), `custom:${DEFAULT_CUSTOM_COLOR}`)
  assert.equal(migrateAccent('rainbow'), DEFAULT_ACCENT)
  assert.equal(migrateAccent(null), DEFAULT_ACCENT)
})

test('logout, switching and returning never adopt an unowned preference', () => {
  withStorage(null, values => {
    values.set(ACCENT_KEY, 'custom:#ee1111')
    values.set('xfit_weight_unit', 'kg')
    const alice = accountStorage('alice')
    assert.equal(getAccent('alice'), DEFAULT_ACCENT)
    setCustomColor('#00ff00', 'alice')
    alice.setItem('xfit_weight_unit', 'kg')
    alice.setItem('xfit_progress_ai_opt_in', '1')
    assert.equal(getAccent(null), 'neutral')
    assert.equal(accountStorage(null).setItem(ACCENT_KEY, 'neutral'), false)
    assert.equal(getAccent('bob'), DEFAULT_ACCENT)
    assert.equal(weightUnit('bob'), 'lbs')
    assert.equal(weightUnit('bob', 'kg'), 'kg')
    assert.equal(accountStorage('bob').getItem('xfit_progress_ai_opt_in'), null)
    setAccent('neutral', 'bob')
    assert.equal(getAccent('alice'), 'custom:#00ff00')
    assert.equal(weightUnit('alice'), 'kg')
    assert.equal(getAccent('bob'), 'neutral')
    assert.equal(values.get(ACCENT_KEY), 'custom:#ee1111')
    assert.notEqual(accountStorage('a:b').key('c'), accountStorage('a').key('b:c'))
    return {}
  })
})

test('invalid saved accents migrate to the default once', () => {
  withStorage('rainbow', () => {
    assert.equal(getAccent('alice'), DEFAULT_ACCENT)
  })
  const stored = withStorage('rainbow', () => ({ result: getAccent('alice') }))
  assert.equal(stored.saved, DEFAULT_ACCENT)
})

test('selecting an accent persists it', () => {
  const selected = withStorage(null, () => ({ result: setAccent('custom:#ff0066', 'alice') }))
  assert.equal(selected.result, 'custom:#ff0066')
  assert.equal(selected.saved, 'custom:#ff0066')
})

test('the custom colour picker validates hex input', () => {
  const selected = withStorage(null, () => ({
    applied: setCustomColor('#abc', 'alice'),
    rejected: setCustomColor('not-a-colour', 'alice'),
    savedAccent: getAccent('alice'),
  }))
  assert.equal(selected.applied, 'custom:#aabbcc')
  assert.equal(selected.rejected, null)
  assert.equal(selected.savedAccent, 'custom:#aabbcc')
  assert.equal(selected.saved, 'custom:#aabbcc')
})

test('hex helpers derive usable HSL tokens and foreground contrast', () => {
  assert.equal(normalizeHex('  #F0A1B2 '), '#f0a1b2')
  assert.equal(normalizeHex('#xyz'), null)
  assert.deepEqual(hexToHsl('#ffffff'), [0, 0, 100])
  assert.equal(customAccentVars('#ffffff')['--custom-foreground'], '0 0% 9%')
  assert.equal(customAccentVars('#000000')['--custom-foreground'], '0 0% 100%')
  assert.equal(customColor('custom:#123456'), '#123456')
  assert.equal(customColor('neutral'), DEFAULT_CUSTOM_COLOR)
  assert.ok(isCustomAccent('custom:#123456'))
  assert.ok(!isCustomAccent('neutral'))
})

test('applying an accent is safe without a DOM', () => {
  const originalDocument = globalThis.document
  delete globalThis.document
  try {
    assert.equal(applyAccent('custom:#ff0066'), 'custom:#ff0066')
    assert.equal(applyAccent('unexpected'), DEFAULT_ACCENT)
  } finally {
    if (originalDocument !== undefined) globalThis.document = originalDocument
  }
})

test('custom CSS variables are written and cleared with the choice', () => {
  const original = globalThis.document
  const props = new Map()
  const root = {
    dataset: {},
    style: {
      setProperty: (key, value) => props.set(key, value),
      removeProperty: (key) => props.delete(key),
    },
  }
  globalThis.document = { documentElement: root }
  try {
    applyAccent('custom:#e11d48')
    assert.equal(root.dataset.accent, 'custom')
    assert.equal(props.get('--custom-h'), '347')
    assert.equal(props.get('--custom-solid-dark'), '54%')
    applyAccent('neutral')
    assert.equal(root.dataset.accent, 'neutral')
    assert.equal(props.size, 0)
  } finally {
    if (original === undefined) delete globalThis.document
    else globalThis.document = original
  }
})
