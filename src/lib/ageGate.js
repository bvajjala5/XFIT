// Minimum-age gate for sign-up. Uttar Fitness is for people aged 13 and over,
// so we confirm the age band before any account is created (COPPA). The answer
// is stored on this device only: it is a gate, not a profile attribute, and is
// never sent to Firestore or analytics.

export const AGE_KEY = 'xfit-age-bracket';
export const ALLOWED_BRACKETS = ['13-17', '18+'];

function getStorage() {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    // Private mode can throw just by touching localStorage.
    return null;
  }
}

/** Return the confirmed age band, or null when the visitor has not confirmed. */
export function getAgeBracket() {
  const storage = getStorage();
  if (!storage) return null;
  try {
    const value = storage.getItem(AGE_KEY);
    return ALLOWED_BRACKETS.includes(value) ? value : null;
  } catch {
    return null;
  }
}

/** Persist a valid age band. Returns false for anything else or a failed write. */
export function saveAgeBracket(bracket) {
  if (!ALLOWED_BRACKETS.includes(bracket)) return false;
  const storage = getStorage();
  if (!storage) return false;
  try {
    storage.setItem(AGE_KEY, bracket);
    return true;
  } catch {
    return false;
  }
}

export function hasAgeConfirmation() {
  return getAgeBracket() !== null;
}
