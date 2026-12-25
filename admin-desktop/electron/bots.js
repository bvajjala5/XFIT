// Shared heuristic for review/test automation accounts that sign in through
// Google. These accounts stay in Firebase untouched — they are only hidden
// from real-user stats and lists.
//
// Observed automation patterns:
//   - Firebase Test Lab: *@cloudtestlabaccounts.com
//   - Explicit dummy testers: *dummy*@gmail.com
//   - Google review/pre-launch throwaway accounts:
//       firstname+lastname.<5 digits>@gmail.com
//     (they sign in once, complete onboarding quickly, and never return)
const GENERATED_GMAIL = /^[a-z]+(?:\.[a-z]+)?\.\d{5,}@gmail\.com$/

function sameUtcDay(a, b) {
  return Boolean(a && b && String(a).slice(0, 10) === String(b).slice(0, 10))
}

export function isBotAccount(email = '', { createdAt = null, lastSignInAt = null } = {}) {
  const e = String(email || '').trim().toLowerCase()
  if (!e) return false
  if (e.endsWith('@cloudtestlabaccounts.com') || e.includes('cloudtestlab')) return true
  if (e.includes('dummy')) return true
  if (!GENERATED_GMAIL.test(e)) return false
  // A real person with an unusual Gmail address like this is unlikely, but if
  // they sign in on more than one day we treat them as real and stop hiding
  // them. The generated review accounts only ever sign in on their first day.
  return sameUtcDay(createdAt, lastSignInAt)
}

export { GENERATED_GMAIL }
