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
  'followers',
  'analyticsDays',
])

// Firestore does not delete subcollections when their parent document is
// deleted, so account deletion has to walk these explicitly.
export const NESTED_COLLECTIONS = Object.freeze({
  foodLogs: Object.freeze(['entries']),
})

export function nestedCollectionsFor(name) {
  return NESTED_COLLECTIONS[name] || []
}
