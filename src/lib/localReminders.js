// On-device workout + meal reminders via Capacitor Local Notifications.
//
// No server push involved: schedules are computed on the phone from the
// user's own data (usual workout hour from recent logs; meal slots skipped
// when that meal is already logged today) and refreshed whenever the app
// is opened or returns to the foreground, plus right after a workout is
// saved. Web/non-native builds are a no-op.
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { collection, doc, getDoc, getDocs, limit, orderBy, query } from 'firebase/firestore/lite';
import { db } from '@/lib/firestore';
import { normalizeWorkoutLog, coerceDate } from '@/lib/workoutLogs';
import { localDateStr } from '@/lib/utils';
import { FREE_DAILY_AI_LIMIT, formatProEndsOn, planSummary } from '@/lib/proPlan';

const ENABLED_KEY = 'xfit_reminders_enabled';
const ID_BASE = 1000;
const HORIZON_DAYS = 7;
// slot index within a day: 0 workout, 1 breakfast, 2 lunch, 3 dinner,
// 4 check-in (20:00), 5 Sunday week-in-review (18:00, Sundays only).
const PRO_EXPIRY_ID = 1901;
const MEAL_SLOTS = [
  { meal: 'breakfast', hour: 8, minute: 30, title: 'Log your breakfast', body: 'A quick breakfast log keeps your nutrition insights accurate.' },
  { meal: 'lunch', hour: 13, minute: 0, title: 'Log your lunch', body: 'You haven’t logged lunch yet — a quick entry keeps your day on track.' },
  { meal: 'dinner', hour: 19, minute: 0, title: 'Log your dinner', body: 'Log dinner while it’s fresh in mind to close out your day.' },
];

function isNative() {
  try { return Capacitor.isNativePlatform(); } catch { return false; }
}

export function remindersEnabled() {
  try { return localStorage.getItem(ENABLED_KEY) === '1'; } catch { return false; }
}

export function setRemindersEnabled(enabled) {
  try {
    if (enabled) localStorage.setItem(ENABLED_KEY, '1');
    else localStorage.removeItem(ENABLED_KEY);
  } catch { /* storage unavailable: treat as off */ }
}

export async function ensureReminderPermission() {
  if (!isNative()) return false;
  try {
    const current = await LocalNotifications.checkPermissions();
    if (current.display === 'granted') return true;
    const asked = await LocalNotifications.requestPermissions();
    return asked.display === 'granted';
  } catch {
    return false;
  }
}

function allReminderIds() {
  const ids = [];
  for (let day = 0; day < HORIZON_DAYS; day += 1) {
    for (let slot = 0; slot < 6; slot += 1) ids.push(ID_BASE + day * 10 + slot);
  }
  ids.push(PRO_EXPIRY_ID);
  return ids;
}

export async function cancelReminders() {
  if (!isNative()) return;
  try {
    await LocalNotifications.cancel({ notifications: allReminderIds().map((id) => ({ id })) });
  } catch { /* best effort */ }
}

function atHour(offsetDays, hour, minute) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  d.setHours(hour, minute, 0, 0);
  return d;
}

/** Most common workout hour (local) over recent logs; 18:00 when unknown. */
export function usualWorkoutHour(logs = []) {
  const counts = new Map();
  const cutoff = Date.now() - 90 * 24 * 60 * 60 * 1000;
  for (const log of logs) {
    const when = coerceDate(log?.completedDate || log?.completedAt || log?.createdAt);
    if (!when || when.getTime() < cutoff) continue;
    const hour = when.getHours();
    counts.set(hour, (counts.get(hour) || 0) + 1);
  }
  let bestHour = 18;
  let bestCount = 0;
  for (const [hour, count] of counts) {
    if (count > bestCount) { bestCount = count; bestHour = hour; }
  }
  return bestCount >= 3 ? bestHour : 18;
}

async function fetchRecentLogs(uid) {
  try {
    const snap = await getDocs(query(collection(db, 'users', uid, 'workouts'), orderBy('completedAt', 'desc'), limit(60)));
    return snap.docs.map((d) => normalizeWorkoutLog({ id: d.id, ...d.data() }));
  } catch {
    return [];
  }
}

async function fetchTodayMealsLogged(uid) {
  try {
    const snap = await getDocs(collection(db, 'users', uid, 'foodLogs', localDateStr(), 'entries'));
    return new Set(snap.docs.map((d) => String(d.data()?.mealType || '').toLowerCase()));
  } catch {
    return new Set();
  }
}

async function fetchTodayCheckinDone(uid) {
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'checkins', localDateStr()));
    return snap.exists();
  } catch {
    return false;
  }
}

async function fetchPlanSummary(uid) {
  const readAll = async (name) => {
    try {
      const snap = await getDocs(collection(db, 'users', uid, name));
      return snap.docs.map((d) => ({ id: d.id, ...(d.data() || {}) }));
    } catch {
      return [];
    }
  };
  const [gifts, notifications] = await Promise.all([readAll('gifts'), readAll('notifications')]);
  return planSummary(gifts, notifications);
}

/**
 * Rebuilds the next 7 days of reminders from current data. Safe to call
 * often (app open, foreground, after a workout): it cancels the previous
 * set first, so today's slots disappear once the workout/meal is logged.
 */
export async function refreshReminderSchedule(uid) {
  if (!isNative() || !uid || !remindersEnabled()) return;
  try {
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') return;

    const [logs, mealsToday, checkinDoneToday, plan] = await Promise.all([fetchRecentLogs(uid), fetchTodayMealsLogged(uid), fetchTodayCheckinDone(uid), fetchPlanSummary(uid)]);
    const workoutHour = usualWorkoutHour(logs);
    const todayKey = localDateStr();
    const doneToday = logs.some((log) => {
      const when = coerceDate(log?.completedDate || log?.completedAt);
      return when && localDateStr(when) === todayKey;
    });

    await cancelReminders();

    const now = new Date();
    const scheduled = [];
    for (let offset = 0; offset < HORIZON_DAYS; offset += 1) {
      const workoutAt = atHour(offset, workoutHour, 0);
      if (workoutAt > now && !(offset === 0 && doneToday)) {
        scheduled.push({
          id: ID_BASE + offset * 10,
          title: 'Time for your workout',
          body: 'You usually train around now — ready when you are.',
          smallIcon: 'ic_notification',
          schedule: { at: workoutAt, allowWhileIdle: true },
        });
      }
      const checkinAt = atHour(offset, 20, 0);
      if (checkinAt > now && !(offset === 0 && checkinDoneToday)) {
        scheduled.push({
          id: ID_BASE + offset * 10 + 4,
          title: 'Daily check-in',
          body: 'Take 20 seconds to check in — your readiness score shapes today’s training.',
          smallIcon: 'ic_notification',
          schedule: { at: checkinAt, allowWhileIdle: true },
        });
      }
      const recapAt = atHour(offset, 18, 0);
      const logsLast7 = logs.filter((log) => {
        const when = coerceDate(log?.completedDate || log?.completedAt);
        return when && when.getTime() >= now.getTime() - 7 * 24 * 60 * 60 * 1000;
      }).length;
      if (recapAt > now && recapAt.getDay() === 0 && logsLast7 > 0) {
        scheduled.push({
          id: ID_BASE + offset * 10 + 5,
          title: 'Your week in review',
          body: 'See this week’s workouts, minutes and calories in Insights.',
          smallIcon: 'ic_notification',
          schedule: { at: recapAt, allowWhileIdle: true },
        });
      }
      MEAL_SLOTS.forEach((slot, i) => {
        const at = atHour(offset, slot.hour, slot.minute);
        if (at <= now) return;
        if (offset === 0 && mealsToday.has(slot.meal)) return;
        scheduled.push({
          id: ID_BASE + offset * 10 + 1 + i,
          title: slot.title,
          body: slot.body,
          smallIcon: 'ic_notification',
          schedule: { at, allowWhileIdle: true },
        });
      });
    }
    // One-off heads-up 3 days before gifted/paid Pro coverage ends.
    if (plan.plan === 'pro' && plan.proUntil) {
      const remindAt = new Date(plan.proUntil);
      remindAt.setDate(remindAt.getDate() - 3);
      remindAt.setHours(9, 0, 0, 0);
      if (remindAt > now) {
        scheduled.push({
          id: PRO_EXPIRY_ID,
          title: 'Your Uttar Pro ends soon',
          body: `Uttar Pro ends on ${formatProEndsOn(plan.proUntil)} \u2014 your daily allowance returns to ${FREE_DAILY_AI_LIMIT} credits after that.`,
          smallIcon: 'ic_notification',
          schedule: { at: remindAt, allowWhileIdle: true },
        });
      }
    }
    if (scheduled.length) await LocalNotifications.schedule({ notifications: scheduled });
  } catch {
    // Reminders are best-effort; never break the app over scheduling.
  }
}
