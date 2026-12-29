import { accountStorage } from './accountStorage.js'

const KEY = 'home-layout-v1'
export const HOME_SECTIONS = ['resume', 'today', 'week', 'focus', 'start', 'links']
const HIDEABLE = [...HOME_SECTIONS, 'quote']

// Keep one position per section, even while hidden. Ignore unknown IDs and
// append new sections in their default order when reading an older layout.
// The header quote is hideable too, but stays in the header instead of the
// card order.
export function homeLayout(value) {
  const known = (ids, allowed = HOME_SECTIONS) => Array.isArray(ids)
    ? ids.filter(id => allowed.includes(id))
    : []
  return {
    order: [...new Set([...known(value?.order), ...HOME_SECTIONS])],
    hidden: [...new Set(known(value?.hidden, HIDEABLE))],
  }
}

export function loadLayout(uid) {
  try { return homeLayout(JSON.parse(accountStorage(uid).getItem(KEY))) }
  catch { return homeLayout() }
}

export function saveLayout(uid, draft) {
  return accountStorage(uid).setItem(KEY, JSON.stringify(homeLayout(draft)))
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
