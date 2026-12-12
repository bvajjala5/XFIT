// Thin wrapper around @capacitor/health-fitness (release 1.2.0).
//
// The plugin registers itself with Capacitor under the name "HealthFitness",
// so `registerPlugin` reaches the native implementation without importing the
// package's JS. That keeps this working before the Capacitor 8 upgrade and the
// one-line dependency change land, and keeps the web bundle free of a native
// module.
//
// Every function returns `{ ok, ... }` and never throws, so UI code can branch
// on state instead of try/catch. Nothing here imports Firestore.

import { Capacitor, registerPlugin } from '@capacitor/core';
import {
  classifyHealthError,
  healthQueryParameters,
  pluginPayloadError,
  reduceMetricValue,
} from './healthSync.js';
import { requestCustomPermissions } from './healthMetrics.js';

const HealthFitness = registerPlugin('HealthFitness');

export const HEALTH_CONNECT_STORE_URL =
  'https://play.google.com/store/apps/details?id=com.google.android.apps.healthdata';

export function isHealthConnectSupported() {
  if (typeof Capacitor?.isNativePlatform !== 'function') return false;
  if (!Capacitor.isNativePlatform()) return false;
  // HealthKit is a separate release; 1.2.0 is Android only.
  return Capacitor.getPlatform() === 'android';
}

function inactiveGroup() {
  return JSON.stringify({ IsActive: false, AccessType: 'READ' });
}

function failure(error) {
  return {
    ok: false,
    code: error?.code ?? 'unknown',
    reason: classifyHealthError(error?.code),
    message: error?.message || '',
  };
}

/**
 * Ask for read access to the enabled metrics only. The user may allow some and
 * deny others; Android does not report which, so the caller learns the real
 * grants from the first sync.
 */
export async function requestHealthPermissions() {
  if (!isHealthConnectSupported()) {
    return { ok: false, code: 'unsupported', reason: 'unsupported' };
  }

  try {
    const response = await HealthFitness.requestHealthPermissions({
      customPermissions: JSON.stringify(requestCustomPermissions()),
      allVariables: inactiveGroup(),
      fitnessVariables: inactiveGroup(),
      healthVariables: inactiveGroup(),
      profileVariables: inactiveGroup(),
      workoutVariables: inactiveGroup(),
    });

    const payloadError = pluginPayloadError(response);
    if (payloadError) {
      return {
        ok: false,
        code: payloadError.code,
        reason: classifyHealthError(payloadError.code),
        message: payloadError.message,
      };
    }
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}

// A Health Connect read must never hang the sync: on emulators and devices
// where the Play services health module is still loading, a plugin read can
// stay pending indefinitely, which left "Sync now" spinning forever (seen on
// the API 36 emulator, Dec 2026). Time out per metric; the sync then records
// that metric as an error and completes the rest.
export const HEALTH_READ_TIMEOUT_MS = 10_000;

function healthReadTimeout() {
  const error = new Error('Health Connect read timed out');
  error.code = 'TIMEOUT';
  return error;
}

function withHealthTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(healthReadTimeout()), ms);
    promise.then(
      (value) => { clearTimeout(timer); resolve(value); },
      (error) => { clearTimeout(timer); reject(error); },
    );
  });
}

/** Read one metric over the local-day window. */
export async function readMetric(metric, window) {
  if (!isHealthConnectSupported()) {
    return { ok: false, code: 'unsupported', reason: 'unsupported' };
  }

  try {
    const response = await withHealthTimeout(
      HealthFitness.getData({
        parameters: JSON.stringify(healthQueryParameters(metric, window)),
      }),
      HEALTH_READ_TIMEOUT_MS,
    );

    const payloadError = pluginPayloadError(response);
    if (payloadError) {
      return {
        ok: false,
        code: payloadError.code,
        reason: classifyHealthError(payloadError.code),
      };
    }

    return { ok: true, value: reduceMetricValue(metric, response) };
  } catch (error) {
    return failure(error);
  }
}

/** Open the Health Connect app so the user can review grants. */
export async function openHealthConnectSettings() {
  if (!isHealthConnectSupported()) {
    return { ok: false, code: 'unsupported', reason: 'unsupported' };
  }
  try {
    await HealthFitness.openHealthConnect();
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}

/**
 * Revoke the app's Health Connect grants. Best effort: the in-app disconnect
 * still removes health-sourced values even if the platform call fails.
 */
export async function revokeHealthPermissions() {
  if (!isHealthConnectSupported()) {
    return { ok: false, code: 'unsupported', reason: 'unsupported' };
  }
  try {
    await HealthFitness.disconnectFromHealthConnect();
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}
