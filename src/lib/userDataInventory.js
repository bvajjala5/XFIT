// Single inventory for data export and account deletion. Adding a user
// subcollection in the app without adding it here fails
// `userDataInventory.test.mjs` on purpose, so deletion and export cannot drift.
export const USER_DATA_COLLECTIONS = Object.freeze([
  'workouts',
  'customWorkouts',
  'goals',
  'healthLogs',
  'messages',
  'schedule',
  'foodLogs',
  'runs',
  'journal',
  'preferences',
  'personalRecords',
  'fcmTokens',
  'customFoods',
  'weightLogs',
  'checkins',
  // Private progress check-ins (1.6.0): photos, measurements and notes.
  'progressCheckins',
  'followers',
  'analyticsDays',
  // Social/XP (1.4.0, server-written; see docs/IMPLEMENTATION_PLAN_SOCIAL_FOCUS.md).
  // blocks entries are `users/{uid}/blocks/{targetUid}` owned by the user.
  'xpEvents',
  'xpHealthDaily',
  'xpDaily',
  'blocks',
  // In-app notifications (Home bell) and admin-gifted Uttar Pro records,
  // written by the Admin Control Hub / server, read by the app.
  'notifications',
  'gifts',
  // Paid Pro subscription state, written only by the Worker after Play
  // verification (users/{uid}/subscription/current); read by the app.
  'subscription',
  // Per-day AI usage counters written by the Worker (users/{uid}/aiUsage/{day}).
  'aiUsage',
])

// Firestore does not delete subcollections when their parent document is
// deleted, so account deletion has to walk these explicitly.
export const NESTED_COLLECTIONS = Object.freeze({
  foodLogs: Object.freeze(['entries']),
})

export function nestedCollectionsFor(name) {
  return NESTED_COLLECTIONS[name] || []
}
