import { Capacitor, registerPlugin } from '@capacitor/core';

// Thin wrapper around the native UttarFocusGuard plugin (Android only,
// Focus Mode V2 skeleton — see docs/IMPLEMENTATION_PLAN_SOCIAL_FOCUS.md).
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

export async function startFocusLock({ packages = [], label = '', unlockWindowMinutes = 60 } = {}) {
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

export async function completeFocusSession({ unlockWindowMinutes = 60 } = {}) {
  if (!isFocusGuardSupported()) return unsupported();
  try {
    const result = await UttarFocusGuard.completeSession({ unlockWindowMinutes });
    return { ok: true, ...result };
  } catch {
    return { ok: false, reason: 'error' };
  }
}
