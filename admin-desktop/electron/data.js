import { getAuth, getDb, getProjectId, isConfigured, ENV_PATH } from './firebase.js'
import { isBotAccount } from './bots.js'

// Aggregate-only product analytics. Kept in its own module so the renderer
// never sees any raw documents.
export { getAnalytics } from './analytics.js'

// Firebase Auth listing is the slow part, so we cache the merged user list for
// a short window and reuse it for the dashboard, search, and pagination.
const CACHE_TTL_MS = 30_000
const MAX_USERS = 20_000
const DAY_MS = 24 * 60 * 60 * 1000

// Subcollections shown as counters on a user's detail page.
const USER_SUBCOLLECTIONS = [
  'workouts',
  'customWorkouts',
  'healthLogs',
  'runs',
  'weightLogs',
  'checkins',
  'progressCheckins',
  'schedule',
  'followers',
  'customFoods',
  'analyticsDays',
]

let cache = { at: 0, users: null }

function invalidate() {
  cache = { at: 0, users: null }
}

function toISO(value) {
  if (!value) return null
  const ms = typeof value === 'number' ? value : Date.parse(value)
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null
}

function milliseconds(value) {
  if (!value) return NaN
  if (value instanceof Date) return value.getTime()
  if (typeof value === 'object' && typeof value.toDate === 'function') return value.toDate().getTime()
  if (typeof value === 'number') return value
  return Date.parse(value)
}

function latestISO(...values) {
  let best = null
  let bestMs = -Infinity
  for (const value of values) {
    const ms = milliseconds(value)
    if (Number.isFinite(ms) && ms > bestMs) {
      bestMs = ms
      best = new Date(ms).toISOString()
    }
  }
  return best
}

/**
 * Latest recorded app activity per user from `users/{uid}/analyticsDays`.
 * Firebase Auth's lastSignInTime only changes when the Google account signs
 * in again, not when a persisted session keeps using the app, so it cannot
 * be used as "last seen".
 */
async function fetchLastActivity() {
  const db = getDb()
  const map = new Map()
  const snap = await db
    .collectionGroup('analyticsDays')
    .select('updatedAt')
    .limit(20000)
    .get()
  snap.forEach((doc) => {
    const uid = doc.ref?.parent?.parent?.id
    if (!uid) return
    const ms = milliseconds(doc.data()?.updatedAt)
    if (!Number.isFinite(ms)) return
    const previous = map.get(uid) || 0
    if (ms > previous) map.set(uid, ms)
  })
  const out = new Map()
  for (const [uid, ms] of map.entries()) out.set(uid, new Date(ms).toISOString())
  return out
}

/** Firestore Timestamps / Dates are not structured-cloneable over IPC. */
function serialize(value) {
  if (value == null) return value
  if (typeof value === 'object' && typeof value.toDate === 'function') {
    return value.toDate().toISOString()
  }
  if (value instanceof Date) return value.toISOString()
  if (Array.isArray(value)) return value.map(serialize)
  if (typeof value === 'object') {
    const out = {}
    for (const [key, item] of Object.entries(value)) out[key] = serialize(item)
    return out
  }
  return value
}

async function listAllAuthUsers() {
  const auth = getAuth()
  const users = []
  let pageToken
  do {
    // eslint-disable-next-line no-await-in-loop
    const page = await auth.listUsers(1000, pageToken)
    users.push(...page.users)
    pageToken = page.pageToken
  } while (pageToken && users.length < MAX_USERS)
  return users
}

function shapeAuthUser(record) {
  const claims = record.customClaims || {}
  const provider = record.providerData?.[0]?.providerId || 'password'
  const createdAt = toISO(record.metadata?.creationTime)
  const lastSignInAt = toISO(record.metadata?.lastSignInTime)
  return {
    uid: record.uid,
    email: record.email || '',
    displayName: record.displayName || '',
    photoURL: record.photoURL || '',
    phoneNumber: record.phoneNumber || '',
    emailVerified: Boolean(record.emailVerified),
    disabled: Boolean(record.disabled),
    provider,
    isBot: isBotAccount(record.email || '', { createdAt, lastSignInAt }),
    role: claims.admin === true ? 'admin' : 'user',
    createdAt,
    lastSignInAt,
  }
}

/** Read every `users/{uid}` profile doc into a Map (id → data). */
async function fetchProfiles() {
  const db = getDb()
  const map = new Map()
  let cursor = null
  for (;;) {
    let query = db
      .collection('users')
      .select(
        'full_name',
        'profile_picture',
        'fitness_goal',
        'experience_level',
        'distance_unit',
        'onboarding_complete',
        'createdAt',
      )
      .orderBy('__name__')
      .limit(300)
    if (cursor) query = query.startAfter(cursor)
    // eslint-disable-next-line no-await-in-loop
    const snap = await query.get()
    if (snap.empty) break
    snap.forEach((doc) => map.set(doc.id, doc.data()))
    cursor = snap.docs[snap.docs.length - 1]
    if (snap.size < 300) break
  }
  return map
}

async function getMergedUsers(force = false) {
  if (!force && cache.users && Date.now() - cache.at < CACHE_TTL_MS) {
    return cache.users
  }

  const [authUsers, profiles, activity] = await Promise.all([
    listAllAuthUsers(),
    fetchProfiles().catch((error) => {
      console.error('[data] profile fetch failed (continuing with Auth data):', error.message)
      return new Map()
    }),
    fetchLastActivity().catch((error) => {
      console.error('[data] activity fetch failed (falling back to Auth sign-in):', error.message)
      return new Map()
    }),
  ])

  const merged = authUsers.map((record) => {
    const base = shapeAuthUser(record)
    const profile = profiles.get(record.uid) || {}
    const hasProfile = profiles.has(record.uid)
    return {
      ...base,
      isBot: isBotAccount(base.email, {
        createdAt: base.createdAt,
        lastSignInAt: base.lastSignInAt,
      }),
      lastActiveAt: latestISO(activity.get(record.uid), base.lastSignInAt),
      fullName: profile.full_name || base.displayName || '',
      profilePicture: profile.profile_picture || base.photoURL || '',
      fitnessGoal: profile.fitness_goal || '',
      experienceLevel: profile.experience_level || '',
      distanceUnit: profile.distance_unit || '',
      onboardingComplete: profile.onboarding_complete === true,
      hasProfile,
    }
  })

  merged.sort((a, b) => Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0))
  cache = { at: Date.now(), users: merged }
  return merged
}

export function getConfig() {
  return {
    configured: isConfigured(),
    projectId: getProjectId(),
    envPath: ENV_PATH,
  }
}

export async function getOverview() {
  const allUsers = await getMergedUsers()
  // "New users" means people: review/test bots are counted separately
  // and excluded from every headline stat and the activity feed.
  const users = allUsers.filter((user) => !user.isBot)
  const now = Date.now()

  const stats = {
    total: users.length,
    active: users.filter((user) => !user.disabled).length,
    admins: users.filter((user) => user.role === 'admin').length,
    suspended: users.filter((user) => user.disabled).length,
    new7d: users.filter((user) => user.createdAt && now - Date.parse(user.createdAt) < 7 * DAY_MS).length,
    new24h: users.filter((user) => user.createdAt && now - Date.parse(user.createdAt) < DAY_MS).length,
    onboarded: users.filter((user) => user.onboardingComplete).length,
    bots: allUsers.length - users.length,
  }

  // New sign-ups per day for the last 14 days.
  const series = []
  const startOfToday = new Date()
  startOfToday.setHours(0, 0, 0, 0)
  for (let i = 13; i >= 0; i -= 1) {
    const dayStart = new Date(startOfToday)
    dayStart.setDate(dayStart.getDate() - i)
    const dayEnd = new Date(dayStart)
    dayEnd.setDate(dayEnd.getDate() + 1)
    const count = users.filter(
      (user) =>
        user.createdAt &&
        Date.parse(user.createdAt) >= dayStart.getTime() &&
        Date.parse(user.createdAt) < dayEnd.getTime(),
    ).length
    series.push({ date: dayStart.toISOString().slice(0, 10), count })
  }

  // A combined "signed up / signed in" feed.
  const activity = []
  for (const user of users) {
    if (user.createdAt) {
      activity.push({ type: 'signup', uid: user.uid, email: user.email, name: user.fullName, at: user.createdAt })
    }
    if (user.lastSignInAt) {
      activity.push({ type: 'signin', uid: user.uid, email: user.email, name: user.fullName, at: user.lastSignInAt })
    }
    if (user.lastActiveAt && Date.parse(user.lastActiveAt) > Date.parse(user.lastSignInAt || 0) + 60_000) {
      activity.push({ type: 'active', uid: user.uid, email: user.email, name: user.fullName, at: user.lastActiveAt })
    }
  }
  activity.sort((a, b) => Date.parse(b.at) - Date.parse(a.at))

  return {
    projectId: getProjectId(),
    stats,
    series,
    activity: activity.slice(0, 30),
    generatedAt: new Date().toISOString(),
    cachedAt: cache.at ? new Date(cache.at).toISOString() : null,
  }
}

export async function listUsers(params = {}) {
  const {
    search = '',
    role = 'all',
    status = 'all',
    bots = 'hide',
    page = 1,
    pageSize = 25,
    refresh = false,
  } = params

  const users = await getMergedUsers(refresh)
  const term = String(search).trim().toLowerCase()

  let filtered = users
  if (term) {
    filtered = filtered.filter(
      (user) =>
        user.email.toLowerCase().includes(term) ||
        user.uid.toLowerCase().includes(term) ||
        (user.fullName || '').toLowerCase().includes(term) ||
        (user.displayName || '').toLowerCase().includes(term),
    )
  }
  if (role === 'admin' || role === 'user') {
    filtered = filtered.filter((user) => user.role === role)
  }
  if (status === 'active') filtered = filtered.filter((user) => !user.disabled)
  else if (status === 'suspended') filtered = filtered.filter((user) => user.disabled)
  const botCount = users.filter((user) => user.isBot).length
  if (bots === 'hide') filtered = filtered.filter((user) => !user.isBot)
  else if (bots === 'only') filtered = filtered.filter((user) => user.isBot)

  const total = filtered.length
  const size = Math.min(Math.max(Number(pageSize) || 25, 1), 200)
  const pages = Math.max(1, Math.ceil(total / size))
  const current = Math.min(Math.max(Number(page) || 1, 1), pages)
  const start = (current - 1) * size

  return {
    users: filtered.slice(start, start + size),
    total,
    botCount,
    page: current,
    pageSize: size,
    pages,
    generatedAt: cache.at ? new Date(cache.at).toISOString() : null,
  }
}

export async function getUser(uid) {
  const auth = getAuth()
  const db = getDb()

  const [record, docSnap, activitySnap] = await Promise.all([
    auth.getUser(uid),
    db.doc(`users/${uid}`).get(),
    db.collection(`users/${uid}/analyticsDays`).select('updatedAt').limit(400).get().catch(() => null),
  ])
  const base = shapeAuthUser(record)
  const profile = docSnap.exists ? serialize(docSnap.data()) : null
  let lastActivityAt = null
  activitySnap?.forEach((day) => {
    lastActivityAt = latestISO(lastActivityAt, day.data()?.updatedAt)
  })
  const lastActiveAt = latestISO(lastActivityAt, base.lastSignInAt)

  const counts = {}
  await Promise.all(
    USER_SUBCOLLECTIONS.map(async (name) => {
      try {
        const snap = await db.collection(`users/${uid}/${name}`).count().get()
        counts[name] = snap.data().count
      } catch {
        counts[name] = null
      }
    }),
  )

  let recentWorkouts = []
  try {
    const snap = await db
      .collection(`users/${uid}/workouts`)
      .orderBy('completedAt', 'desc')
      .limit(8)
      .get()
    recentWorkouts = snap.docs.map((doc) => ({ id: doc.id, ...serialize(doc.data()) }))
  } catch {
    recentWorkouts = []
  }

  let plan = { tier: 'free', dailyLimit: 50, proUntil: null, daysLeft: 0, viaPaid: false }
  try {
    const [giftSnap, notifSnap, subscriptionSnap] = await Promise.all([
      db.collection(`users/${uid}/gifts`).limit(100).get(),
      db.collection(`users/${uid}/notifications`).limit(200).get(),
      db.doc(`users/${uid}/subscription/current`).get().catch(() => null),
    ])
    plan = computeProPlan(
      giftSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
      notifSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
      subscriptionSnap?.exists ? subscriptionSnap.data() : null,
    )
  } catch {
    // Keep the free-plan default; the drawer can still gift.
  }

  let aiUsage = { today: 0, last30Days: 0, limit: plan.tier === 'pro' ? UTTAR_PRO_DAILY_LIMIT : 50 }
  try {
    // Read enough recent history to cover 30 days (and any legacy gaps)
    // without requiring a descending __name__ index, then sort locally.
    const usageSnap = await db.collection(`users/${uid}/aiUsage`).limit(400).get()
    const todayKey = new Date().toISOString().slice(0, 10)
    const cutoff = Date.now() - 30 * DAY_MS
    let last30Days = 0
    for (const doc of usageSnap.docs) {
      const count = Number(doc.data()?.count || 0)
      if (doc.id === todayKey) aiUsage.today = count
      const at = Date.parse(doc.id)
      if (Number.isFinite(at) && at >= cutoff) last30Days += count
    }
    aiUsage.last30Days = last30Days
  } catch {
    // Keep the zeroed defaults.
  }

  return { ...base, lastActiveAt, profile, counts, recentWorkouts, plan, aiUsage }
}

export async function setRole({ uid, role }) {
  if (role !== 'admin' && role !== 'user') {
    throw new Error(`Unknown role: ${role}`)
  }
  const auth = getAuth()
  const record = await auth.getUser(uid)
  const claims = { ...(record.customClaims || {}) }
  if (role === 'admin') claims.admin = true
  else delete claims.admin

  await auth.setCustomUserClaims(uid, claims)
  invalidate()
  return { uid, role, email: record.email || '' }
}

export async function setSuspended({ uid, suspended }) {
  const auth = getAuth()
  const next = Boolean(suspended)
  const record = await auth.updateUser(uid, { disabled: next })
  invalidate()
  return { uid, suspended: next, email: record.email || '' }
}

// The Uttar Pro pack a gift grants. Mirrors worker/aiLimit.js — the worker
// only honours gift records carrying exactly these values, and raises the
// user's daily AI limit to UTTAR_PRO_DAILY_LIMIT for UTTAR_PRO_GIFT_DAYS
// days from when they accept (free tier is 50/day).
const UTTAR_PRO_DAILY_LIMIT = 500
const UTTAR_PRO_GIFT_DAYS = 30
const PRO_PRODUCT_ID = 'uttar_pro_monthly'

function paidProUntilMs(subscription, nowMs) {
  if (!subscription || subscription.source !== 'play_billing') return 0
  if (subscription.productId !== PRO_PRODUCT_ID) return 0
  const expiry = Number(subscription.expiryTimeMs)
  if (!Number.isFinite(expiry) || expiry <= 0 || expiry > nowMs + 400 * DAY_MS) return 0
  return expiry
}

function computeProPlan(gifts, notifications, subscription = null) {
  const byId = new Map((gifts || []).map((g) => [String(g.id), g]))
  const times = []
  for (const n of notifications || []) {
    if (!n || n.type !== 'gift' || n.responded !== 'accepted') continue
    const g = byId.get(String(n.giftId || ''))
    if (!g || g.kind !== 'uttar_pro' || g.tier !== 'pro'
      || Number(g.dailyLimit) !== UTTAR_PRO_DAILY_LIMIT
      || Number(g.days) !== UTTAR_PRO_GIFT_DAYS) continue
    const t = Date.parse(n.respondedAt || '')
    if (Number.isFinite(t)) times.push(t)
  }
  const now = Date.now()
  let giftUntil = 0
  const valid = times.filter((t) => t <= now + DAY_MS && t >= now - 366 * DAY_MS).sort((a, b) => a - b)
  for (const t of valid) giftUntil = Math.max(giftUntil, t) + UTTAR_PRO_GIFT_DAYS * DAY_MS
  const paidUntil = paidProUntilMs(subscription, now)
  const until = Math.max(giftUntil, paidUntil)
  const isPro = until > now
  return {
    tier: isPro ? 'pro' : 'free',
    dailyLimit: isPro ? UTTAR_PRO_DAILY_LIMIT : 50,
    proUntil: until > 0 ? new Date(until).toISOString() : null,
    daysLeft: isPro ? Math.max(1, Math.ceil((until - now) / DAY_MS)) : 0,
    viaPaid: paidUntil > now,
  }
}

export async function giftUttarPro({ uid, note = '' }) {
  if (!uid) throw new Error('Missing user id.')
  const safeNote = String(note || '').slice(0, 200)
  const db = getDb()
  const auth = getAuth()
  const record = await auth.getUser(uid)
  const now = new Date().toISOString()
  const giftRef = db.collection(`users/${uid}/gifts`).doc()
  const notifRef = db.collection(`users/${uid}/notifications`).doc(giftRef.id)
  const payload = {
    kind: 'uttar_pro',
    tier: 'pro',
    dailyLimit: UTTAR_PRO_DAILY_LIMIT,
    days: UTTAR_PRO_GIFT_DAYS,
    status: 'pending',
    note: safeNote || null,
    createdAt: now,
    createdBy: 'admin-control-hub',
  }
  await Promise.all([
    giftRef.set({ ...payload, id: giftRef.id, uid, email: record.email || '' }),
    notifRef.set({
      id: giftRef.id,
      type: 'gift',
      giftId: giftRef.id,
      kind: 'uttar_pro',
      tier: 'pro',
      dailyLimit: UTTAR_PRO_DAILY_LIMIT,
      days: UTTAR_PRO_GIFT_DAYS,
      title: 'Uttar Pro gift',
      body: `You've been gifted Uttar Pro for ${UTTAR_PRO_GIFT_DAYS} days — ${UTTAR_PRO_DAILY_LIMIT} AI uses a day.`,
      note: safeNote || null,
      createdAt: now,
      status: 'pending',
      responded: null,
      popupDismissed: false,
    }),
  ])
  return { uid, giftId: giftRef.id, dailyLimit: UTTAR_PRO_DAILY_LIMIT, days: UTTAR_PRO_GIFT_DAYS, email: record.email || '' }
}
