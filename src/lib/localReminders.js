// On-device workout + meal reminders via Capacitor Local Notifications.
//
// No server push involved: schedules are computed on the phone from the
// user's own data (usual workout hour from recent logs; meal slots skipped
// when that meal is already logged today) and refreshed whenever the app
// is opened or returns to the foreground, plus right after a workout is
// saved. Web/non-native builds are a no-op.
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore/lite';
import { db } from '@/lib/firestore';
import { normalizeWorkoutLog, coerceDate } from '@/lib/workoutLogs';
import { localDateStr } from '@/lib/utils';

const ENABLED_KEY = 'xfit_reminders_enabled';
const ID_BASE = 1000;
const HORIZON_DAYS = 7;
// slot index within a day: 0 workout, 1 breakfast, 2 lunch, 3 dinner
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
    for (let slot = 0; slot < 4; slot += 1) ids.push(ID_BASE + day * 10 + slot);
  }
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

    const [logs, mealsToday] = await Promise.all([fetchRecentLogs(uid), fetchTodayMealsLogged(uid)]);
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
          schedule: { at: workoutAt, allowWhileIdle: true },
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
          schedule: { at, allowWhileIdle: true },
        });
      });
    }
    if (scheduled.length) await LocalNotifications.schedule({ notifications: scheduled });
  } catch {
    // Reminders are best-effort; never break the app over scheduling.
  }
}
