// Always bind the owner at the call site. A delayed save must still belong
// to the account that started it, even if another tab has signed in since.
export function accountPrefix(uid) {
  return uid ? `xfit:user:${encodeURIComponent(uid)}:` : null
}

export function accountStorage(uid) {
  const prefix = accountPrefix(uid)
  const key = name => prefix && prefix + name
  return {
    key,
    getItem(name) {
      try { return prefix ? localStorage.getItem(key(name)) : null }
      catch { return null }
    },
    setItem(name, value) {
      if (!prefix) return false
      try { localStorage.setItem(key(name), String(value)); return true }
      catch { return false }
    },
    removeItem(name) {
      try { if (prefix) localStorage.removeItem(key(name)) }
      catch { /* Storage may be disabled. */ }
    },
  }
}

export function weightUnit(uid, profileUnit) {
  const saved = accountStorage(uid).getItem('xfit_weight_unit')
  return saved === 'lbs' || saved === 'kg' ? saved : profileUnit === 'kg' ? 'kg' : 'lbs'
}
