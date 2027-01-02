import { Capacitor, registerPlugin } from '@capacitor/core';

const RunTracking = registerPlugin('RunTracking');

export function isNativeRunTrackingAvailable() {
  return Capacitor.isNativePlatform();
}

export async function startNativeRunTracking(options = {}) {
  if (!isNativeRunTrackingAvailable()) return { ok: false, reason: 'web' };
  try { return await RunTracking.start(options); } catch (e) { console.warn('[RunTracking] start failed', e); return { ok: false }; }
}

export async function pauseNativeRunTracking() {
  if (!isNativeRunTrackingAvailable()) return { ok: false, reason: 'web' };
  try { return await RunTracking.pause(); } catch (e) { console.warn('[RunTracking] pause failed', e); return { ok: false }; }
}

export async function resumeNativeRunTracking(options = {}) {
  if (!isNativeRunTrackingAvailable()) return { ok: false, reason: 'web' };
  try { return await RunTracking.resume(options); } catch (e) { console.warn('[RunTracking] resume failed', e); return { ok: false }; }
}

export async function stopNativeRunTracking() {
  if (!isNativeRunTrackingAvailable()) return { ok: false, reason: 'web' };
  try { return await RunTracking.stop(); } catch (e) { console.warn('[RunTracking] stop failed', e); return { ok: false }; }
}

export async function getNativeRunState() {
  if (!isNativeRunTrackingAvailable()) return null;
  try { return await RunTracking.getState(); } catch { return null; }
}

export async function addNativeRunStateListener(handler) {
  if (!isNativeRunTrackingAvailable()) return { remove: async () => {} };
  try { return await RunTracking.addListener('stateUpdate', handler); } catch { return { remove: async () => {} }; }
}

export async function addNativeRunLocationListener(handler) {
  if (!isNativeRunTrackingAvailable()) return { remove: async () => {} };
  try { return await RunTracking.addListener('locationUpdate', handler); } catch { return { remove: async () => {} }; }
}

export async function addNativeRunErrorListener(handler) {
  if (!isNativeRunTrackingAvailable()) return { remove: async () => {} };
  try { return await RunTracking.addListener('locationError', handler); } catch { return { remove: async () => {} }; }
}
