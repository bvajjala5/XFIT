import { accountStorage } from './accountStorage.js'
// Firestore + native wiring for the Health Connect sync (release 1.2.0).
//
// The decision logic lives in `healthSync.js` and is unit-tested; this module
// only supplies real reads and writes. Nothing here runs on the web (the
// caller gates on `isHealthConnectSupported`).

import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore/lite';
import { db } from './firestore';
import {
  HEALTH_CONNECT_SOURCE,
  HEALTH_METRICS,
  isManualField,
  syncableMetrics,
} from './healthMetrics';
import { normalizeHealthSources } from './healthConnect';
import {
  isHealthSourcedDoc,
  localDateKey,
  syncHealth,
} from './healthSync';
import {
  isHealthConnectSupported,
  isHealthSyncSupported,
  readMetric,
  readHealthWorkouts,
  requestHealthPermissions,
  revokeHealthPermissions,
} from './nativeHealth';
import { buildExternalWorkoutDoc } from './externalWorkouts';
import { awardAfterWrite } from './socialAward';
import {
  clearHealthDeviceConnected,
  isHealthDeviceConnected,
  markHealthDeviceConnected,
} from './healthDevice';

const DISCONNECT_WINDOW_DAYS = 30;

// Auto-sync bookkeeping: opening the app syncs Health Connect in the
// background when the last successful sync is older than this, so there is
// no manual Sync button to hunt for. Manual syncs reset the same clock.
export const HEALTH_LAST_SYNC_KEY = 'xfit_hc_last_sync_ms';
const AUTO_SYNC_MIN_INTERVAL_MS = 30 * 60 * 1000;

export function readHealthLastSyncMs(uid) {
  try {
    const value = Number(accountStorage(uid).getItem(HEALTH_LAST_SYNC_KEY));
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

function markHealthSyncNow(uid) {
  try { accountStorage(uid).setItem(HEALTH_LAST_SYNC_KEY, String(Date.now())); } catch {}
}

export async function loadHealthLog(uid, date) {
  if (!uid) return {};
  const snap = await getDoc(doc(db, 'users', uid, 'healthLogs', date));
  return snap.exists() ? snap.data() : {};
}

export async function loadHealthLogsForDates(uid, dates = []) {
  if (!uid || !Array.isArray(dates) || dates.length === 0) return [];
  const rows = await Promise.all(dates.map(async (date) => {
    try {
      const snap = await getDoc(doc(db, 'users', uid, 'healthLogs', date));
      return snap.exists() ? { id: snap.id, ...snap.data() } : null;
    } catch {
      return null;
    }
  }));
  return rows.filter(Boolean);
}

/** Map per-metric sync outcomes to the persisted permission state. */
export function mapPermissionStates(metricStates = {}) {
  const map = {};
  for (const [key, state] of Object.entries(metricStates)) {
    if (state === 'granted' || state === 'no_data') {
      map[key] = 'granted';
    } else if (state === 'manual_kept') {
      map[key] = 'manual';
    } else if (state === 'denied') {
      map[key] = 'denied';
    } else if (state === 'unavailable' || state === 'misconfigured') {
      map[key] = 'unavailable';
    } else {
      map[key] = 'error';
    }
  }
  return map;
}

/**
 * One-tap "Use Health Connect for this?" — remove a manual entry for a field so
 * the next sync can overwrite it with the Health Connect value.
 */
export async function replaceManualMetric({ uid, date, field }) {
  if (!uid || !date || !field) return { ok: false };
  const logRef = doc(db, 'users', uid, 'healthLogs', date);
  const snap = await getDoc(logRef);
  if (!snap.exists()) return { ok: false, reason: 'no_log' };
  const data = snap.data();
  const manual = isManualField({
    field,
    sources: data.sources || {},
    legacyStepsSource: data.steps_source,
  });
  if (!manual) {
    return { ok: false, reason: 'not_manual' };
  }
  // A merge preserves omitted nested keys. Remove this source explicitly.
  const updates = { [field]: deleteField(), sources: { [field]: deleteField() } };
  if (field === 'steps') updates.steps_source = deleteField();
  await setDoc(logRef, updates, { merge: true });
  return { ok: true };
}

async function syncExternalWorkouts(uid, now = new Date()) {
  if (!uid || !isHealthSyncSupported()) return { ok: false, imported: 0 };
  const endDate = new Date(now);
  const startDate = new Date(now);
  startDate.setDate(startDate.getDate() - 30);

  const workoutsRes = await readHealthWorkouts({ startDate, endDate, limit: 100 });
  if (!workoutsRes.ok) return { ok: false, imported: 0, reason: workoutsRes.reason || workoutsRes.code };
  const rawWorkouts = Array.isArray(workoutsRes.workouts) ? workoutsRes.workouts : [];
  if (rawWorkouts.length === 0) return { ok: true, imported: 0 };

  // Native Uttar logs for overlap dedup.
  let nativeLogs = [];
  try {
    const snap = await getDocs(collection(db, 'users', uid, 'workoutLogs'));
    nativeLogs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch {
    nativeLogs = [];
  }

  const source = isHealthConnectSupported() ? 'health_connect' : 'apple_health';
  let imported = 0;
  for (const raw of rawWorkouts) {
    const docData = buildExternalWorkoutDoc(raw, source, nativeLogs);
    if (!docData.date || !docData.sourceWorkoutId) continue;
    const id = docData.sourceWorkoutId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 180);
    await setDoc(doc(db, 'users', uid, 'externalWorkouts', id), {
      ...docData,
      updatedAt: serverTimestamp(),
    }, { merge: true });
    imported++;
  }
  return { ok: true, imported };
}

export async function syncHealthForUser({
  uid,
  existingLog = {},
  now = new Date(),
  reason = 'manual',
  lastSyncAtMs = null,
  metrics = syncableMetrics(),
  updateUser,
} = {}) {
  if (!uid) return { status: 'skipped', reason: 'signed_out' };
  if (!isHealthSyncSupported()) {
    return { status: 'skipped', reason: 'unsupported' };
  }

  const result = await syncHealth({
    platform: isHealthConnectSupported() ? 'android' : 'ios',
    now,
    reason,
    lastSyncAtMs,
    metrics,
    existingLog,
    readMetric,
    writeHealthLog: async (date, payload) => {
      await setDoc(
        doc(db, 'users', uid, 'healthLogs', date),
        { ...payload, date, health_synced_at: serverTimestamp() },
        { merge: true },
      );
    },
    writeWeight: async (docId, payload) => {
      await setDoc(doc(db, 'users', uid, 'weightLogs', docId), payload, {
        merge: true,
      });
    },
    updateUser,
  });

  // A successful read proves this device holds the Health Connect grants.
  // Remember it locally so a new phone asks to connect explicitly instead of
  // inheriting the account's "connected" flag from another device.
  const readSucceeded = Object.values(result.metricStates || {}).some((state) =>
    state === 'granted' || state === 'no_data' || state === 'manual_kept');
  if (result.status === 'written' || readSucceeded) {
    markHealthDeviceConnected(uid);
    markHealthSyncNow(uid);
    try {
      result.externalWorkouts = await syncExternalWorkouts(uid, now);
    } catch (e) {
      result.externalWorkouts = { ok: false, reason: e?.message || 'error' };
    }
  }

  if (result.status === 'written') {
    // Server re-reads the health log and awards only the delta since the
    // last sync (idempotent by tracker doc). Fire-and-forget.
    void awardAfterWrite({ kind: 'health', date: result.date }, uid);
  }
  return result;
}

/**
 * Background sync on app open: only when this device is linked and the last
 * successful sync is stale. Safe to call on every app start — it no-ops on
 * web, on unlinked devices, and inside the throttle window.
 */
export async function maybeAutoSyncHealth(uid, { updateUser } = {}) {
  if (!uid || !isHealthSyncSupported()) return { status: 'skipped', reason: 'unsupported' };
  if (!isHealthDeviceConnected(uid)) return { status: 'skipped', reason: 'not_connected' };
  const lastSyncMs = readHealthLastSyncMs(uid);
  if (lastSyncMs && Date.now() - lastSyncMs < AUTO_SYNC_MIN_INTERVAL_MS) {
    return { status: 'skipped', reason: 'fresh' };
  }
  const existingLog = await loadHealthLog(uid, localDateKey(new Date()));
  return syncHealthForUser({
    uid,
    existingLog,
    reason: 'foreground',
    updateUser,
  });
}

/**
 * Request access, run the first sync, and persist connection state.
 * Returns `{ ok:false, reason }` when Health Connect is missing or the user
 * declined everything.
 */
export async function connectHealth({
  uid,
  userData = {},
  now = new Date(),
  updateUser,
} = {}) {
  if (!uid) return { ok: false, reason: 'signed_out' };
  if (!isHealthSyncSupported()) return { ok: false, reason: 'unsupported' };

  const permission = await requestHealthPermissions();
  if (!permission.ok) return permission;

  const date = localDateKey(now);
  const existingLog = await loadHealthLog(uid, date);
  const sync = await syncHealthForUser({
    uid,
    existingLog,
    now,
    reason: 'manual',
  });

  if (sync.status === 'skipped') {
    return { ok: false, reason: sync.reason };
  }

  if (sync.status === 'unavailable') {
    return { ok: false, reason: 'unavailable', metricStates: sync.metricStates };
  }

  const metricStates = mapPermissionStates(sync.metricStates);
  const granted = Object.values(metricStates).some((state) => state === 'granted' || state === 'manual');
  if (!granted) {
    return { ok: false, reason: 'denied', metricStates };
  }

  const platform = isHealthConnectSupported() ? 'android' : 'ios';
  const sourceKey = platform === 'ios' ? 'apple' : 'google';
  const sources = normalizeHealthSources(userData.health_sources);
  if (!sources.includes(sourceKey)) sources.push(sourceKey);

  await updateUser?.({
    health_sources: sources,
    health_metrics: metricStates,
    health_connected_at: userData.health_connected_at || new Date(now),
    health_last_sync_at: new Date(now),
    health_sync_platform: platform,
  });

  return { ok: true, sync, metricStates };
}

/**
 * Disconnect: revoke platform access, then delete health-sourced values from
 * the last 30 days. Manual entries are untouched.
 */
export async function disconnectHealthForUser({
  uid,
  userData = {},
  now = new Date(),
  refreshUser,
} = {}) {
  if (!uid) return { ok: false, reason: 'signed_out' };

  // Best effort: a platform failure must not block local cleanup.
  await revokeHealthPermissions();
  clearHealthDeviceConnected();

  const cutoff = localDateKey(
    new Date(now.getTime() - DISCONNECT_WINDOW_DAYS * 24 * 60 * 60 * 1000),
  );

  let healthLogsCleaned = 0;
  const logDocs = await getDocs(
    query(collection(db, 'users', uid, 'healthLogs'), where('date', '>=', cutoff)),
  );

  for (const logDoc of logDocs.docs) {
    const data = logDoc.data();
    const sources = { ...(data.sources || {}) };
    const updates = {};
    let dirty = false;

    for (const metric of HEALTH_METRICS) {
      if (!metric.field) continue;
      const healthSourced =
        sources[metric.field] === HEALTH_CONNECT_SOURCE ||
        (metric.field === 'steps' &&
          sources.steps == null &&
          data.steps_source === HEALTH_CONNECT_SOURCE);
      if (!healthSourced) continue;
      updates[metric.field] = deleteField();
      updates.sources ??= {};
      updates.sources[metric.field] = deleteField();
      dirty = true;
    }

    if (data.steps_source === HEALTH_CONNECT_SOURCE) {
      updates.steps_source = deleteField();
      dirty = true;
    }

    if (!dirty) continue;

    updates.health_synced_at = deleteField();

    await setDoc(logDoc.ref, updates, { merge: true });
    healthLogsCleaned += 1;
  }

  let weightsCleaned = 0;
  const weightDocs = await getDocs(
    query(
      collection(db, 'users', uid, 'weightLogs'),
      where('source', '==', HEALTH_CONNECT_SOURCE),
    ),
  );
  for (const weightDoc of weightDocs.docs) {
    const data = weightDoc.data();
    if (data.date && data.date < cutoff) continue;
    if (!isHealthSourcedDoc(data)) continue;
    await deleteDoc(weightDoc.ref);
    weightsCleaned += 1;
  }

  await setDoc(
    doc(db, 'users', uid),
    {
      health_metrics: deleteField(),
      health_connected_at: deleteField(),
      health_last_sync_at: deleteField(),
      health_sync_platform: deleteField(),
      health_sources: normalizeHealthSources(userData.health_sources).filter(
        (key) => key !== 'google' && key !== 'apple',
      ),
    },
    { merge: true },
  );

  await refreshUser?.();

  return { ok: true, healthLogsCleaned, weightsCleaned };
}
