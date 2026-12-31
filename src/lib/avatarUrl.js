// Google returns profile photos at a small fixed size (commonly `=s96-c`).
// Rendering that into a 80px circle on a high-DPI screen looks soft. Ask Google
// for a larger version of the same image; leave other hosts exactly as-is.
export function avatarImageUrl(url, size = 400) {
  if (typeof url !== 'string' || !url) return ''
  if (!/googleusercontent\.com/i.test(url)) return url
  const pixels = Math.max(1, Math.floor(Number(size) || 400))
  return url.replace(/=s\d+/i, `=s${pixels}`)
}

function cleanUrl(value) {
  return typeof value === 'string' ? value.trim() : ''
}

/**
 * One avatar resolution path for every surface (Home header, Profile sheet,
 * notifications, social). Stored profile photo first, then the Firebase/Google
 * photo, then the initial.
 */
export function profilePhotoUrl(userData, firebaseUser, size = 400) {
  const stored = cleanUrl(userData?.profile_picture)
  const google = cleanUrl(firebaseUser?.photoURL)
  return avatarImageUrl(stored || google, size)
}

export function profileInitial(userData, firebaseUser) {
  const name = cleanUrl(userData?.full_name) || cleanUrl(firebaseUser?.displayName) || 'U'
  return (name.trim().charAt(0) || 'U').toUpperCase()
}

/**
 * Fields to merge into users/{uid} when the document is missing a name or a
 * photo. Only missing values are patched: a user-set/custom photo is never
 * overwritten, and the same rule protects a name the person edited.
 */
export function profileBackfillPatch(userData, firebaseUser) {
  const patch = {}
  const data = userData && typeof userData === 'object' ? userData : {}
  const storedPhoto = cleanUrl(data.profile_picture)
  const googlePhoto = cleanUrl(firebaseUser?.photoURL)
  if (!storedPhoto && googlePhoto) patch.profile_picture = googlePhoto
  const storedName = cleanUrl(data.full_name)
  const googleName = cleanUrl(firebaseUser?.displayName)
  if (!storedName && googleName) patch.full_name = googleName
  return Object.keys(patch).length ? patch : null
}
