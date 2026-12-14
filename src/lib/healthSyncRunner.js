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
  MANUAL_SOURCE,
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
  readMetric,
  requestHealthPermissions,
  revokeHealthPermissions,
} from './nativeHealth';
import { awardAfterWrite } from './socialAward';
import {
  clearHealthDeviceConnected,
  markHealthDeviceConnected,
} from './healthDevice';

const DISCONNECT_WINDOW_DAYS = 30;

export async function loadHealthLog(uid, date) {
  if (!uid) return {};
  const snap = await getDoc(doc(db, 'users', uid, 'healthLogs', date));
  return snap.exists() ? snap.data() : {};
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
  if ((data.sources || {})[field] !== MANUAL_SOURCE) {
    return { ok: false, reason: 'not_manual' };
  }
  const sources = { ...(data.sources || {}) };
  delete sources[field];
  const updates = { [field]: deleteField() };
  if (Object.keys(sources).length) updates.sources = sources;
  else updates.sources = deleteField();
  await setDoc(logRef, updates, { merge: true });
  return { ok: true };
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
  if (!isHealthConnectSupported()) {
    return { status: 'skipped', reason: 'unsupported' };
  }

  const result = await syncHealth({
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
  }

  if (result.status === 'written') {
    // Server re-reads the health log and awards only the delta since the
    // last sync (idempotent by tracker doc). Fire-and-forget.
    void awardAfterWrite({ kind: 'health', date: result.date });
  }
  return result;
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
  if (!isHealthConnectSupported()) return { ok: false, reason: 'unsupported' };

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
  const granted = Object.values(metricStates).some((state) => state === 'granted');
  if (!granted) {
    return { ok: false, reason: 'denied', metricStates };
  }

  const sources = normalizeHealthSources(userData.health_sources);
  if (!sources.includes('google')) sources.push('google');

  await updateUser?.({
    health_sources: sources,
    health_metrics: metricStates,
    health_connected_at: userData.health_connected_at || new Date(now),
    health_last_sync_at: new Date(now),
    health_sync_platform: 'android',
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
      delete sources[metric.field];
      dirty = true;
    }

    if (data.steps_source === HEALTH_CONNECT_SOURCE) {
      updates.steps_source = deleteField();
      dirty = true;
    }

    if (!dirty) continue;

    if (Object.keys(sources).length) updates.sources = sources;
    else updates.sources = deleteField();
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
        (key) => key !== 'google',
      ),
    },
    { merge: true },
  );

  await refreshUser?.();

  return { ok: true, healthLogsCleaned, weightsCleaned };
}
