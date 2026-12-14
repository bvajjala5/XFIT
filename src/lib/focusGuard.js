import { Capacitor, registerPlugin } from '@capacitor/core';

// Thin wrapper around the native UttarFocusGuard plugin (Android only,
// Focus Mode app locking — see docs/IMPLEMENTATION_PLAN_SOCIAL_FOCUS.md).
// Every function returns { ok, ... } and never throws. The plugin is
// registered by name only, so the web build carries no native module and
// the wrapper degrades to { ok:false, reason:'unsupported' } off-Android.
const UttarFocusGuard = registerPlugin('UttarFocusGuard');

export function isFocusGuardSupported() {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

function unsupported(extra = {}) {
  return { ok: false, reason: 'unsupported', ...extra };
}

export async function getFocusGuardStatus() {
  if (!isFocusGuardSupported()) {
    return unsupported({ usageAccessGranted: false, overlayAccessGranted: false, locking: false, lockedPackages: [] });
  }
  try {
    const status = await UttarFocusGuard.getStatus();
    return { ok: true, ...status };
  } catch (error) {
    return { ok: true, usageAccessGranted: false, overlayAccessGranted: false, locking: false, lockedPackages: [], error: String(error) };
  }
}

export async function openUsageAccessSettings() {
  if (!isFocusGuardSupported()) return unsupported();
  try {
    await UttarFocusGuard.openUsageAccessSettings();
    return { ok: true };
  } catch {
    return { ok: false, reason: 'error' };
  }
}

export async function openOverlaySettings() {
  if (!isFocusGuardSupported()) return unsupported();
  try {
    const result = await UttarFocusGuard.openOverlaySettings();
    return { ok: result?.opened !== false };
  } catch {
    return { ok: false, reason: 'error' };
  }
}

export async function listLaunchableApps() {
  if (!isFocusGuardSupported()) return unsupported({ apps: [] });
  try {
    const result = await UttarFocusGuard.listLaunchableApps();
    return { ok: true, apps: Array.isArray(result?.apps) ? result.apps : [] };
  } catch {
    return { ok: true, apps: [] };
  }
}

export const FOCUS_UNLOCK_WINDOW_KEY = 'xfit_focus_unlock_minutes';
export const FOCUS_UNLOCK_WINDOW_DEFAULT = 30;
export const FOCUS_UNLOCK_WINDOW_OPTIONS = [15, 30, 45, 60, 90, 120];

export function readFocusUnlockMinutes() {
  try {
    const n = Number(localStorage.getItem(FOCUS_UNLOCK_WINDOW_KEY));
    if (FOCUS_UNLOCK_WINDOW_OPTIONS.includes(n)) return n;
  } catch {}
  return FOCUS_UNLOCK_WINDOW_DEFAULT;
}

export function saveFocusUnlockMinutes(minutes) {
  const n = Number(minutes);
  const value = FOCUS_UNLOCK_WINDOW_OPTIONS.includes(n) ? n : FOCUS_UNLOCK_WINDOW_DEFAULT;
  try { localStorage.setItem(FOCUS_UNLOCK_WINDOW_KEY, String(value)); } catch {}
  return value;
}

export async function startFocusLock({ packages = [], label = '', unlockWindowMinutes = FOCUS_UNLOCK_WINDOW_DEFAULT } = {}) {
  if (!isFocusGuardSupported()) return unsupported({ started: false });
  const cleaned = [...new Set(packages.filter(Boolean))];
  if (!cleaned.length) return { ok: false, reason: 'no_packages', started: false };
  try {
    const result = await UttarFocusGuard.startLocking({
      packages: cleaned,
      label,
      unlockWindowMinutes,
    });
    return { ok: true, ...result };
  } catch {
    return { ok: false, reason: 'error', started: false };
  }
}

export async function stopFocusLock() {
  if (!isFocusGuardSupported()) return unsupported();
  try {
    await UttarFocusGuard.stopLocking();
    return { ok: true };
  } catch {
    return { ok: false, reason: 'error' };
  }
}

export async function completeFocusSession({ unlockWindowMinutes = FOCUS_UNLOCK_WINDOW_DEFAULT } = {}) {
  if (!isFocusGuardSupported()) return unsupported();
  try {
    const result = await UttarFocusGuard.completeSession({ unlockWindowMinutes });
    return { ok: true, ...result };
  } catch {
    return { ok: false, reason: 'error' };
  }
}
