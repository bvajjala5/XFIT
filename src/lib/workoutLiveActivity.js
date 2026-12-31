import { Capacitor, registerPlugin } from '@capacitor/core';
import { App } from '@capacitor/app';

const WorkoutLiveActivity = registerPlugin('WorkoutLiveActivity');

function withTimeout(promise, ms = 2500) {
  let timer;
  return Promise.race([
    Promise.resolve(promise).finally(() => clearTimeout(timer)),
    new Promise((resolve) => { timer = setTimeout(() => resolve(null), ms); }),
  ]);
}

export function isWorkoutLiveActivityNative() {
  try {
    return Capacitor.isNativePlatform() && ['ios', 'android'].includes(Capacitor.getPlatform());
  } catch {
    return false;
  }
}

export async function checkWorkoutLiveActivitySupport() {
  if (!isWorkoutLiveActivityNative()) return { supported: false, enabled: false };
  try {
    return await withTimeout(WorkoutLiveActivity.isSupported());
  } catch {
    return { supported: false, enabled: false };
  }
}

export async function startWorkoutLiveActivity(state) {
  if (!isWorkoutLiveActivityNative()) return null;
  try {
    return await withTimeout(WorkoutLiveActivity.start(state));
  } catch (error) {
    console.warn('Could not start workout live activity.', error);
    return null;
  }
}

export async function updateWorkoutLiveActivity(state) {
  if (!isWorkoutLiveActivityNative()) return null;
  try {
    return await withTimeout(WorkoutLiveActivity.update(state));
  } catch (error) {
    console.warn('Could not update workout live activity.', error);
    return null;
  }
}

export async function endWorkoutLiveActivity() {
  if (!isWorkoutLiveActivityNative()) return null;
  try {
    return await withTimeout(WorkoutLiveActivity.end());
  } catch {
    return null;
  }
}

export function addWorkoutActionListener(handler) {
  if (!isWorkoutLiveActivityNative()) return () => {};
  let handle;
  App.addListener('appUrlOpen', (event) => {
    try {
      const raw = event?.url || '';
      const url = new URL(raw);
      if (url.protocol !== 'xfit:' || url.hostname !== 'workout-action') return;
      const action = url.searchParams.get('action') || url.pathname.replace(/^\//, '') || '';
      if (action) handler(String(action));
    } catch {
      // ignore malformed URLs
    }
  }).then((h) => { handle = h; }).catch(() => {});
  return () => { try { handle?.remove?.(); } catch { /* ignore */ } };
}
