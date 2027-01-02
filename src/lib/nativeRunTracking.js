import { Capacitor, registerPlugin } from '@capacitor/core';

const RunTracking = registerPlugin('RunTracking');

export function isNativeRunTrackingAvailable() {
  return Capacitor.isNativePlatform();
}

export async function startNativeRunTracking() {
  if (!isNativeRunTrackingAvailable()) return { ok: false, reason: 'web' };
  try {
    return await RunTracking.start();
  } catch (e) {
    console.warn('[RunTracking] native start failed', e);
    return { ok: false, reason: 'error' };
  }
}

export async function stopNativeRunTracking() {
  if (!isNativeRunTrackingAvailable()) return { ok: false, reason: 'web' };
  try {
    return await RunTracking.stop();
  } catch (e) {
    console.warn('[RunTracking] native stop failed', e);
    return { ok: false, reason: 'error' };
  }
}

export async function updateNativeRunNotification({ title, text }) {
  if (!isNativeRunTrackingAvailable()) return { ok: false, reason: 'web' };
  try {
    return await RunTracking.updateNotification({ title, text });
  } catch {
    return { ok: false, reason: 'error' };
  }
}

export async function getNativeRunState() {
  if (!isNativeRunTrackingAvailable()) return null;
  try {
    return await RunTracking.getState();
  } catch {
    return null;
  }
}

export async function addNativeRunLocationListener(handler) {
  if (!isNativeRunTrackingAvailable()) return { remove: async () => {} };
  try {
    return await RunTracking.addListener('locationUpdate', handler);
  } catch {
    return { remove: async () => {} };
  }
}

export async function addNativeRunErrorListener(handler) {
  if (!isNativeRunTrackingAvailable()) return { remove: async () => {} };
  try {
    return await RunTracking.addListener('locationError', handler);
  } catch {
    return { remove: async () => {} };
  }
}
