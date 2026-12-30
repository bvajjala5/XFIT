import { accountStorage } from './accountStorage.js'

const KEY = 'home-layout-v1'
// Calm default: today's workout first, then daily habits and weekly progress.
// Extra widgets stay one tap away from Edit Home instead of competing at once.
export const HOME_SECTIONS = ['resume', 'start', 'today', 'week', 'focus', 'links']
export const HOME_DEFAULT_HIDDEN = ['focus']
const HIDEABLE = [...HOME_SECTIONS, 'quote']

// Keep one position per section, even while hidden. Ignore unknown IDs and
// append new sections in their default order when reading an older layout.
// The header quote is hideable too, but stays in the header instead of the
// card order. A saved layout keeps whatever visibility the person chose.
export function homeLayout(value) {
  const known = (ids, allowed = HOME_SECTIONS) => Array.isArray(ids)
    ? ids.filter(id => allowed.includes(id))
    : []
  return {
    order: [...new Set([...known(value?.order), ...HOME_SECTIONS])],
    hidden: Array.isArray(value?.hidden)
      ? [...new Set(known(value.hidden, HIDEABLE))]
      : [...HOME_DEFAULT_HIDDEN],
  }
}

export function loadLayout(uid) {
  try { return homeLayout(JSON.parse(accountStorage(uid).getItem(KEY))) }
  catch { return homeLayout() }
}

// Legacy layouts remain unchanged until the owner saves an edit.
export function editableLayout(layout) {
  const { hidden, order } = homeLayout(layout)
  return { order, hidden: hidden.filter(id => id !== 'today') }
}

export function saveLayout(uid, draft) {
  return accountStorage(uid).setItem(KEY, JSON.stringify(editableLayout(draft)))
}

export function watchLayout(uid, update) {
  const key = accountStorage(uid).key(KEY)
  const onStorage = event => {
    if (event.key === key || event.key === null) update(loadLayout(uid))
  }
  window.addEventListener('storage', onStorage)
  return () => window.removeEventListener('storage', onStorage)
}

export function moveSection(order, id, direction) {
  const from = order.indexOf(id)
  const to = from + direction
  if (from < 0 || to < 0 || to >= order.length) return order
  const next = [...order]
  next.splice(from, 1)
  next.splice(to, 0, id)
  return next
}
