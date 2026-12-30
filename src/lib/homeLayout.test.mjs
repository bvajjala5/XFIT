import test from 'node:test'
import assert from 'node:assert/strict'
import { HOME_DEFAULT_HIDDEN, HOME_SECTIONS, homeLayout, moveSection, loadLayout, saveLayout } from './homeLayout.js'

test('default layout is calm and puts today’s workout first', () => {
  assert.deepEqual(homeLayout(), {
    order: ['resume', 'start', 'today', 'week', 'focus', 'links'],
    hidden: ['focus'],
  })
  assert.deepEqual(homeLayout({ order: 'bad', hidden: null }), homeLayout())
  // A saved layout that deliberately shows everything stays that way.
  assert.deepEqual(homeLayout({ hidden: [] }).hidden, [])
})

test('missing, unknown or duplicate sections cannot produce duplicate cards', () => {
  const layout = homeLayout({ order: ['week', 'obsolete', 'today', 'week'], hidden: ['focus', 'bad', 'focus'] })
  assert.deepEqual(layout.order, ['week', 'today', 'resume', 'start', 'focus', 'links'])
  assert.deepEqual(layout.hidden, ['focus'])
  assert.equal(moveSection(layout.order, 'week', -1), layout.order)
  assert.equal(moveSection(layout.order, 'links', 1), layout.order)
  assert.equal(moveSection(layout.order, 'unknown', 1), layout.order)
  assert.equal(moveSection(layout.order, 'week', 1)[1], 'week')
  assert.equal(layout.order[0], 'week')
})

test('the header quote can be hidden independently of the card order', () => {
  const layout = homeLayout({ hidden: ['quote', 'quote', 'bad'] })
  assert.deepEqual(layout.order, HOME_SECTIONS)
  assert.deepEqual(layout.hidden, ['quote'])
  assert.equal(moveSection(layout.order, 'quote', 1), layout.order)
})

test('saved layout is private to the active UID, including after reset and corrupt data', t => {
  const store = new Map([['xfit_home_widgets_v1', '["week"]']])
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous)
    else delete globalThis.localStorage
  })
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, value),
  } })
  const draft = { order: moveSection(HOME_SECTIONS, 'today', -1), hidden: ['start'] }
  assert.deepEqual(HOME_DEFAULT_HIDDEN, ['focus'])
  assert.deepEqual(loadLayout('a'), homeLayout())
  store.set('xfit:user:a:home-layout-v1', JSON.stringify({ ...draft, hidden: ['today', 'links'] }))
  assert.deepEqual(loadLayout('a').hidden, ['today', 'links'])
  assert.equal(saveLayout('a', loadLayout('a')), true)
  assert.deepEqual(loadLayout('a'), { ...draft, hidden: ['links'] })
  assert.equal(saveLayout('a', draft), true)
  assert.equal(saveLayout(null, draft), false)
  assert.deepEqual(loadLayout('b'), homeLayout())
  assert.deepEqual(loadLayout('a'), draft)
  saveLayout('b', { hidden: ['week'] })
  saveLayout('a', homeLayout())
  assert.deepEqual(loadLayout('a'), homeLayout())
  assert.deepEqual(loadLayout('b').hidden, ['week'])
  store.set('xfit:user:a:home-layout-v1', '{')
  assert.deepEqual(loadLayout('a'), homeLayout())
  Object.defineProperty(globalThis, 'localStorage', { get() { throw new Error('blocked') } })
  assert.deepEqual(loadLayout('a'), homeLayout())
  assert.equal(saveLayout('a', draft), false)
})
