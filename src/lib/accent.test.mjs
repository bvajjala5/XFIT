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
  const values = new Map(saved === null ? [] : [[ACCENT_KEY, saved]])
  globalThis.localStorage = {
    getItem: (key) => (values.has(key) ? values.get(key) : null),
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  }
  try {
    return { ...run(values), saved: values.get(ACCENT_KEY) ?? null }
  } finally {
    if (original === undefined) delete globalThis.localStorage
    else globalThis.localStorage = original
  }
}

test('only neutral ink and custom colours are accepted', () => {
  assert.equal(migrateAccent('neutral'), DEFAULT_ACCENT)
  assert.equal(migrateAccent('custom:#abc123'), 'custom:#abc123')
  assert.equal(migrateAccent('custom:#ABC'), 'custom:#aabbcc')
  assert.equal(migrateAccent('custom:nope'), DEFAULT_ACCENT)
  // Blueprint users move to the same blue as a custom colour.
  assert.equal(migrateAccent('blueprint'), `custom:${DEFAULT_CUSTOM_COLOR}`)
  assert.equal(migrateAccent('rainbow'), DEFAULT_ACCENT)
  assert.equal(migrateAccent(null), DEFAULT_ACCENT)
})

test('invalid saved accents migrate to neutral once', () => {
  withStorage('rainbow', () => {
    assert.equal(getAccent(), DEFAULT_ACCENT)
  })
  const stored = withStorage('rainbow', () => ({ result: getAccent() }))
  assert.equal(stored.saved, DEFAULT_ACCENT)
})

test('selecting an accent persists it', () => {
  const selected = withStorage(null, () => ({ result: setAccent('custom:#ff0066') }))
  assert.equal(selected.result, 'custom:#ff0066')
  assert.equal(selected.saved, 'custom:#ff0066')
})

test('the custom colour picker validates hex input', () => {
  const selected = withStorage(null, () => ({
    applied: setCustomColor('#abc'),
    rejected: setCustomColor('not-a-colour'),
    savedAccent: getAccent(),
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
