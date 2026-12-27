// Goals tracker: pure logic + persistence for the Home screen goals popup.
// No top-level browser-API or firebase imports so `node --test` can load this
// module directly; firestore is imported dynamically inside loadGoals/saveGoals.

import { startOfLocalWeek } from './utils.js'
import { logTimestamp } from './workoutLogs.js'

export const STORAGE_KEY = 'xfit_goals_tracker_v1'
export const GOALS_CHANGED = 'xfit-goals-changed'
export const STARTER_SEEDED_KEY = 'xfit_goals_starter_seeded_v1'

export const STARTER_GOALS = Object.freeze([
  'Start your first check-in',
  'Complete your first workout',
  'Log your first meal',
  'Set up your weekly split',
  'Ask Uttar AI to make a personalized workout',
])

// Known auto-evaluable goal patterns. Text is matched case-insensitively.
// Each rule maps to a field on the context object produced by computeContext.
export const localDateStr = (d = new Date()) => new Intl.DateTimeFormat('en-CA').format(d)

export const RULE_HINTS = {
  meal_log: {
    patterns: ['log a meal', 'log meal', 'first meal', 'log your first meal', 'logged a meal', 'food log'],
    hint: 'Auto: marked done when you log a meal',
  },
  split: {
    patterns: ['weekly split', 'workout split', 'training split', 'set up your split', 'setup your split', 'set up a split'],
    hint: 'Auto: marked done when you set up your weekly split',
  },
  ai_workout: {
    patterns: ['personalized workout', 'ai workout', 'ask uttar', 'uttar ai workout'],
    hint: 'Auto: marked done when you save an Uttar AI workout',
  },
  workout: {
    patterns: ['workout', 'exercise', 'train', 'session', 'sessions'],
    hint: 'Auto: marked done when you complete a workout',
  },
  checkin: {
    patterns: ['check-in', 'check in', 'checkin'],
    hint: 'Auto: marked done when you complete a daily check-in',
  },
  streak: {
    patterns: ['streak'],
    hint: 'Auto: marked done when your streak reaches the number in the text',
  },
  minutes: {
    patterns: ['minute', 'minutes', 'min', 'mins'],
    hint: 'Auto: marked done when weekly minutes reach the number in the text',
  },
  calories: {
    patterns: ['calorie', 'calories', 'cal', 'cals', 'kcal'],
    hint: 'Auto: marked done when weekly calories reach the number in the text',
  },
  steps: {
    patterns: ['step', 'steps'],
    hint: 'Auto: marked done when today’s step goal is reached',
  },
  water: {
    patterns: ['water', 'hydration', 'hydrate', 'hydrated'],
    hint: 'Auto: marked done when today’s water goal is reached',
  },
  sleep: {
    patterns: ['sleep', 'slept'],
    hint: 'Auto: marked done when today’s sleep goal is reached',
  },
  nutrition: {
    patterns: ['nutrition', 'meal', 'meals', 'food', 'eat', 'eating', 'protein'],
    hint: 'Auto: marked done when you log a meal or your check-in says nutrition was on track',
  },
  run: {
    patterns: ['run', 'running', 'jog', 'jogging', '5k', '10k'],
    hint: 'Auto: marked done when a run is logged this week',
  },
  walk: {
    patterns: ['walk', 'walking', 'stroll'],
    hint: 'Auto: marked done when a walk is logged this week',
  },
  strength: {
    patterns: ['strength', 'weights', 'weightlifting', 'lifting', 'lift', 'dumbbell', 'gym'],
    hint: 'Auto: marked done when a strength session is logged this week',
  },
  yoga: {
    patterns: ['yoga', 'stretch', 'stretching', 'mobility', 'pilates'],
    hint: 'Auto: marked done when a mobility or yoga session is logged this week',
  },
  cardio: {
    patterns: ['cardio', 'hiit', 'interval', 'intervals', 'cycling', 'cycle', 'bike', 'swim', 'rowing'],
    hint: 'Auto: marked done when a cardio session is logged this week',
  },
}

// Specific/numeric rules are checked before the generic "workout" catch-all,
// so "30 min workout" is a minutes goal rather than 30 workouts. Activity
// words beat the generic catch-all too, so "go on a run" becomes a run goal.
export const RULE_PRIORITY = [
  'meal_log', 'split', 'ai_workout',
  'steps', 'water', 'sleep', 'streak', 'minutes', 'calories', 'nutrition',
  'run', 'walk', 'strength', 'yoga', 'cardio', 'checkin', 'workout',
]

const hasWord = (text, word) => new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}s?\\b`, 'i').test(text)

// Returns a rule name ('workout' | 'checkin' | 'streak' | 'minutes' | 'calories')
// if the goal text matches a known auto-evaluable pattern, otherwise null.
export function inferRule(text) {
  if (typeof text !== 'string' || !text.trim()) return null
  const t = text.toLowerCase()
  for (const rule of RULE_PRIORITY) {
    for (const p of RULE_HINTS[rule].patterns) {
      if (hasWord(t, p)) return rule
    }
  }
  return null
}

// Extract the first number from the goal text (used as a numeric target).
// "10k steps" means 10,000, while "30 min" stays 30.
function targetNumber(text, fallback = 1) {
  const k = /(\d+(?:\.\d+)?)\s*k\b/i.exec(text || '')
  if (k) {
    const n = Number(k[1]) * 1000
    return Number.isFinite(n) && n > 0 ? Math.round(n) : fallback
  }
  const m = /(\d+(?:\.\d+)?)/.exec(text || '')
  if (!m) return fallback
  const n = Number(m[1])
  return Number.isFinite(n) && n > 0 ? Math.round(n) : fallback
}

// A manual check is tied to the day it was made for recurring goals, so they
// untick the next day. Milestones stay checked once completed. Goals saved
// before doneOn existed keep working.
function manualDone(item, ctx) {
  if (!item?.done) return false
  const cadence = inferCadence(item?.text, inferRule(item?.text))
  if (cadence === 'milestone') return true
  if (cadence === 'weekly') {
    // Keep a manual weekly check for the current local week.
    if (!item.doneOn) return true
    try {
      const now = ctx?.todayStr ? new Date(ctx.todayStr + 'T00:00:00') : new Date()
      const doneDate = new Date(item.doneOn + 'T00:00:00')
      return startOfLocalWeek(doneDate).getTime() === startOfLocalWeek(now).getTime()
    } catch { return item.doneOn === ctx?.todayStr }
  }
  // daily / streak / default: only today
  return !item.doneOn || item.doneOn === ctx?.todayStr
}

export function cadenceLabel(text) {
  const rule = inferRule(text)
  const cadence = inferCadence(text, rule)
  if (cadence === 'daily') return 'Daily'
  if (cadence === 'weekly') return 'Weekly'
  if (cadence === 'streak') return 'Streak'
  return 'Milestone'
}

// True when activity alone satisfies an auto goal (ignores manual checks).
// Used to show an "automatic" state that can't be unticked by tapping.
export function autoSatisfied(item, ctx) {
  if (!item || !inferRule(item.text)) return false
  return evaluateGoal({ ...item, done: false, doneOn: null }, ctx)
}

// Returns true if the goal should currently count as done.
// Auto rules are satisfied by the matching activity OR by a manual check
// (so users can always tick a goal they've completed themselves).
export function evaluateGoal(item, ctx) {
  if (!item) return false
  const rule = inferRule(item.text)
  if (!rule) return manualDone(item, ctx)
  const cadence = inferCadence(item.text, rule)
  if (cadence === 'milestone') {
    // One-off starter/setup goals can still auto-complete from real app state.
    let auto = false
    switch (rule) {
      case 'meal_log':
        auto = !!ctx.mealLogged
        break
      case 'split':
        auto = !!ctx.hasSplit
        break
      case 'ai_workout':
        auto = !!ctx.hasAIWorkout
        break
      case 'workout':
        auto = (ctx.totalWorkouts || 0) >= targetNumber(item.text, 1)
        break
      case 'checkin':
        auto = !!ctx.checkinToday || !!ctx.hasCheckin
        break
      default:
        auto = false
    }
    return auto || manualDone(item, ctx)
  }
  const daily = cadence === 'daily'
  let auto = false
  switch (rule) {
    case 'meal_log':
      auto = !!ctx.mealLogged
      break
    case 'split':
      auto = !!ctx.hasSplit
      break
    case 'ai_workout':
      auto = !!ctx.hasAIWorkout
      break
    case 'workout':
      auto = ((daily ? ctx.todayWorkouts : ctx.weekWorkouts) || 0) >= targetNumber(item.text, 1)
      break
    case 'checkin':
      // A check-in goal follows the saved daily check-in, not a workout log.
      // Milestone/first check-in goals can complete from any recorded check-in.
      auto = !!ctx.checkinToday || !!ctx.hasCheckin
      break
    case 'streak':
      auto = (ctx.streak || 0) >= targetNumber(item.text, 1)
      break
    case 'minutes':
      auto = ((daily ? ctx.todayMinutes : ctx.weekMinutes) || 0) >= targetNumber(item.text, 150)
      break
    case 'calories':
      auto = ((daily ? ctx.todayCalories : ctx.weekCalories) || 0) >= targetNumber(item.text, 500)
      break
    case 'steps':
      auto = (ctx.todaySteps || 0) >= targetNumber(item.text, ctx.stepGoal || 10000)
      break
    case 'water':
      auto = (ctx.todayWater || 0) >= targetNumber(item.text, ctx.waterGoal || 8)
      break
    case 'sleep':
      auto = (ctx.todaySleepHours || 0) >= targetNumber(item.text, ctx.sleepGoal || 8)
      break
    case 'nutrition':
      auto = !!ctx.nutritionOnTrack || !!ctx.mealLogged
      break
    case 'run':
    case 'walk':
    case 'strength':
    case 'yoga':
    case 'cardio': {
      const bucket = daily ? ctx.todayActivity : ctx.activity
      auto = (bucket?.[rule] || 0) >= targetNumber(item.text, 1)
      break
    }
    default:
      return manualDone(item, ctx)
  }
  return auto || manualDone(item, ctx)
}

// Derive the data context (today, streak, weekly totals) from workout logs.
// Deterministic when `now` is passed. The week is Sunday-to-now, matching the
// Home "This week" card rather than a rolling seven-day window.
function activityType(log) {
  const raw = [
    log?.workout_type, log?.workoutType, log?.type, log?.title, log?.name, log?.workout_title,
  ].filter(Boolean).join(' ').toLowerCase()
  if (/\brun|jog/.test(raw)) return 'run'
  if (/\bwalk|steps?/.test(raw)) return 'walk'
  if (/strength|weights?|lift|dumbbell|gym|resistance/.test(raw)) return 'strength'
  if (/yoga|stretch|mobility|pilates/.test(raw)) return 'yoga'
  if (/hiit|interval|cardio|cycl|bike|swim|row/.test(raw)) return 'cardio'
  return 'workout'
}

// A goal's cadence decides which time window an auto rule uses.
// - daily: "go on a run", "drink water" — satisfied by today's activity only.
// - weekly: "run 3 times this week", "150 min" — satisfied by this week.
// - milestone: one-off targets ("run a 5k", "lose 5 kg") — manual on/off.
const DAILY_WORDS = /\b(today|daily|every\s*day|everyday|each\s*day|every\s*(morning|night|evening))\b/i
const WEEKLY_WORDS = /\b(this\s*week|weekly|per\s*week|every\s*week|each\s*week|times?\s*a\s*week|times?\s*\/\s*week|\/\s*week)\b/i
const MILESTONE_WORDS = /\b(reach|get to|hit|lose|gain|drop|weigh|weight\s+of|pr\b|personal\s+best|marathon|half\s*marathon|first\b|total|set\s*up|setup)\b/i
const FIRST_TIME_MILESTONE = /\b(first\b|set\s*up|setup|all\s*time|total)\b/i
const DISTANCE_GOAL = /\b(\d+(?:\.\d+)?\s*(k|km|mi|mile|miles|metres?|meters?)\b|marathon|half\s*marathon)\b/i

export function inferCadence(text, rule = inferRule(text)) {
  const t = (text || '').toLowerCase()
  if (WEEKLY_WORDS.test(t)) return 'weekly'
  if (DAILY_WORDS.test(t)) return 'daily'
  // No auto rule: treat as a one-off milestone (manual on/off) unless it
  // clearly reads like a recurring habit.
  if (!rule) return MILESTONE_WORDS.test(t) ? 'milestone' : 'milestone'
  // One-off setup/first-time goals should complete once and stay complete.
  if (FIRST_TIME_MILESTONE.test(t)) return 'milestone'
  if (rule === 'streak') return 'streak'
  if (rule === 'minutes' || rule === 'calories') return 'weekly'
  if (rule === 'steps' || rule === 'water' || rule === 'sleep' || rule === 'nutrition' || rule === 'checkin') return 'daily'
  // Starter/setup goals are one-off milestones unless the text says otherwise.
  if (rule === 'meal_log' || rule === 'split' || rule === 'ai_workout') return 'milestone'
  // Activity / workout: a number > 1 means "N times" (this week). A bare
  // action ("go on a run", "do a workout") defaults to TODAY so yesterday's
  // activity doesn't auto-complete it. Distance targets (5k/10k/marathon)
  // are one-off milestones, not weekly counts.
  if (rule === 'run' || rule === 'walk' || rule === 'strength' || rule === 'yoga' || rule === 'cardio' || rule === 'workout') {
    if (DISTANCE_GOAL.test(text || '') && rule !== 'workout') return 'milestone'
    return targetNumber(text, 1) > 1 ? 'weekly' : 'daily'
  }
  return 'milestone'
}

export function computeContext(logs = [], now = new Date(), extra = {}) {
  const list = Array.isArray(logs) ? logs : []
  const time = (log) => logTimestamp(log)
  const weekStart = startOfLocalWeek(now).getTime()
  const weekLogs = list.filter((l) => time(l) >= weekStart && time(l) <= now.getTime())
  const todayStr = localDateStr(now)
  const todayLogs = list.filter((l) => time(l) > 0 && localDateStr(new Date(time(l))) === todayStr)
  const todayLogged = todayLogs.length > 0

  // Deterministic streak (same walk-back logic as utils.calcStreak, but
  // anchored at `now` instead of Date.now()).
  const dates = [...new Set(list
    .map((l) => time(l))
    .filter((value) => value > 0)
    .map((value) => localDateStr(new Date(value))))].sort().reverse()
  let streak = 0
  for (let i = 0; i < 90; i++) {
    const check = localDateStr(new Date(now.getTime() - i * 86400000))
    if (dates.includes(check)) streak++
    else if (i > 0) break
  }

  const activity = { run: 0, walk: 0, strength: 0, yoga: 0, cardio: 0, workout: 0 }
  weekLogs.forEach((log) => { activity[activityType(log)] += 1 })
  const todayActivity = { run: 0, walk: 0, strength: 0, yoga: 0, cardio: 0, workout: 0 }
  todayLogs.forEach((log) => { todayActivity[activityType(log)] += 1 })

  const number = (value, fallback = 0) => {
    const n = Number(value)
    return Number.isFinite(n) ? n : fallback
  }

  return {
    todayStr,
    todayLogged,
    checkinToday: !!extra.checkinToday,
    hasCheckin: !!extra.hasCheckin || !!extra.checkinToday,
    streak,
    weekWorkouts: weekLogs.length,
    weekMinutes: Math.round(weekLogs.reduce((s, l) => s + (l.duration_seconds || 0), 0) / 60),
    weekCalories: weekLogs.reduce((s, l) => s + (l.calories_burned || 0), 0),
    activity,
    todayWorkouts: todayLogs.length,
    totalWorkouts: list.length,
    todayMinutes: Math.round(todayLogs.reduce((s, l) => s + (l.duration_seconds || 0), 0) / 60),
    todayCalories: todayLogs.reduce((s, l) => s + (l.calories_burned || 0), 0),
    todayActivity,
    todaySteps: Math.max(0, number(extra.steps)),
    stepGoal: Math.max(1, number(extra.stepGoal, 10000)),
    todayWater: Math.max(0, number(extra.water)),
    waterGoal: Math.max(1, number(extra.waterGoal, 8)),
    todaySleepHours: Math.max(0, number(extra.sleepHours)),
    sleepGoal: Math.max(1, number(extra.sleepGoal, 8)),
    nutritionOnTrack: !!extra.nutritionOnTrack,
    mealLogged: !!extra.mealLogged,
    hasSplit: !!extra.hasSplit,
    hasAIWorkout: !!extra.hasAIWorkout,
  }
}

// Progress over the whole list: level drives the button color,
// fraction drives the ring/percentage.
export function computeProgress(items = [], ctx = {}) {
  const list = Array.isArray(items) ? items.filter(Boolean) : []
  if (!list.length) return { total: 0, done: 0, fraction: 0, level: 'empty' }
  const done = list.filter((item) => evaluateGoal(item, ctx)).length
  const fraction = done / list.length
  let level
  if (done === 0) level = 'red'
  else if (done === list.length) level = 'green'
  else level = 'orange'
  return { total: list.length, done, fraction, level }
}

// ---- persistence -----------------------------------------------------------

export function loadLocal() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function saveLocal(items) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.isArray(items) ? items : []))
  } catch {
    /* no-op in Node or when storage is blocked */
  }
}

export function broadcast() {
  try {
    window.dispatchEvent(new CustomEvent(GOALS_CHANGED))
  } catch {
    /* no-op outside a browser */
  }
}

// ---- firestore-backed persistence (dynamic imports only) -------------------

function seededStarterFlag() {
  try { return window.localStorage.getItem(STARTER_SEEDED_KEY) === '1' } catch { return false }
}
function markStarterSeeded() {
  try { window.localStorage.setItem(STARTER_SEEDED_KEY, '1') } catch { /* no-op */ }
}

export function starterGoals() {
  return STARTER_GOALS.map((text, i) => ({
    id: `g_starter_${i + 1}`,
    text,
    done: false,
    createdAt: Date.now() + i,
    starter: true,
  }))
}

export function maybeSeedStarterGoals(items) {
  const list = Array.isArray(items) ? items : []
  if (list.length > 0 || seededStarterFlag()) return list
  markStarterSeeded()
  return starterGoals()
}

export async function loadGoals(uid) {
  if (!uid) {
    const local = maybeSeedStarterGoals(loadLocal())
    if (local !== loadLocal()) saveLocal(local)
    return local
  }
  try {
    const [{ doc, getDoc }, { db }] = await Promise.all([
      import('firebase/firestore/lite'),
      import('./firestore'),
    ])
    const snap = await getDoc(doc(db, 'users', uid, 'goals', 'checklist'))
    if (!snap.exists()) {
      const seeded = maybeSeedStarterGoals(loadLocal())
      if (seeded.length > 0) {
        saveLocal(seeded)
        // Persist seeded starter goals for signed-in users so they survive reinstalls.
        try {
          const { setDoc } = await import('firebase/firestore/lite')
          await setDoc(doc(db, 'users', uid, 'goals', 'checklist'), { items: seeded, updatedAt: Date.now() }, { merge: true })
        } catch { /* local copy is enough */ }
      }
      return seeded
    }
    const data = snap.data()
    const goals = Array.isArray(data?.items) ? data.items : []
    const next = goals.length === 0 ? maybeSeedStarterGoals(goals) : goals
    if (goals.length === 0 && next.length > 0) {
      try {
        const { setDoc } = await import('firebase/firestore/lite')
        await setDoc(doc(db, 'users', uid, 'goals', 'checklist'), { items: next, updatedAt: Date.now() }, { merge: true })
      } catch { /* no-op */ }
    }
    saveLocal(next)
    if (next.length > 0) markStarterSeeded()
    return next
  } catch {
    return maybeSeedStarterGoals(loadLocal())
  }
}

export async function saveGoals(uid, items) {
  const list = Array.isArray(items) ? items : []
  saveLocal(list)
  try {
    if (uid) {
      const [{ doc, setDoc }, { db }] = await Promise.all([
        import('firebase/firestore/lite'),
        import('./firestore'),
      ])
      await setDoc(doc(db, 'users', uid, 'goals', 'checklist'), { items: list, updatedAt: Date.now() }, { merge: true })
    }
  } catch {
    /* local copy already saved; sync can retry later */
  } finally {
    // Broadcast only after the (attempted) Firestore write so listeners that
    // re-read the doc can't fetch the PRE-write snapshot and revert this save.
    // Cross-tab listeners still update instantly via the 'storage' event.
    broadcast()
  }
}

// ---- list mutations (each returns a fresh array and callers persist it) ----

export function addItem(items, text) {
  const clean = (text || '').trim()
  if (!clean) return Array.isArray(items) ? [...items] : []
  const list = Array.isArray(items) ? items : []
  return [...list, { id: `g_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, text: clean, done: false, createdAt: Date.now() }]
}

export function removeItem(items, id) {
  return (Array.isArray(items) ? items : []).filter((i) => i?.id !== id)
}

export function toggleDone(items, id, today = localDateStr()) {
  return (Array.isArray(items) ? items : []).map((i) => {
    if (i?.id !== id) return i
    const cadence = inferCadence(i?.text, inferRule(i?.text))
    let checked
    if (cadence === 'milestone') {
      checked = !!i.done
    } else if (cadence === 'weekly') {
      // Checked if manually done in the current local week.
      if (!i.done) checked = false
      else if (!i.doneOn) checked = true
      else {
        try {
          const doneDate = new Date(i.doneOn + 'T00:00:00')
          const nowDate = new Date(today + 'T00:00:00')
          checked = startOfLocalWeek(doneDate).getTime() === startOfLocalWeek(nowDate).getTime()
        } catch { checked = i.doneOn === today }
      }
    } else {
      // daily/streak: a check from a previous day already shows as unticked,
      // so one tap should tick it for today rather than clearing old value.
      checked = !!i.done && (!i.doneOn || i.doneOn === today)
    }
    return { ...i, done: !checked, doneOn: checked ? null : today }
  })
}
