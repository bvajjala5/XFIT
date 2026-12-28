import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyHealthError,
  hasHealthConnection,
  manualHealthPatch,
  displayWeight,
  healthQueryParameters,
  healthWeightDocId,
  healthWeightPayload,
  isHealthSourcedDoc,
  localDateKey,
  localDayWindow,
  mergeHealthLog,
  parseBlocks,
  pluginPayloadError,
  reduceMetricValue,
  shouldSkipSync,
  syncHealth,
  toHealthDate,
} from './healthSync.js';
import { metricByKey, metricForField, syncableMetrics } from './healthMetrics.js';

test('manual replacement can identify each syncable metric by its stored field', () => {
  for (const metric of syncableMetrics()) {
    assert.equal(metricForField(metric.field)?.label, metric.label);
  }
});

const HC = 'health_connect';
const MANUAL = 'manual';

test('local date key is yyyy-mm-dd in the device timezone', () => {
  const date = new Date(2026, 11, 11, 17, 2, 0);
  assert.equal(localDateKey(date), '2026-12-11');
  assert.match(localDateKey(), /^\d{4}-\d{2}-\d{2}$/);
});

test('day window starts at local midnight, not 24 hours ago', () => {
  const now = new Date(2026, 11, 11, 17, 2, 30, 250);
  const { start, end } = localDayWindow(now);
  assert.equal(start.getFullYear(), 2026);
  assert.equal(start.getMonth(), 11);
  assert.equal(start.getDate(), 11);
  assert.equal(start.getHours(), 0);
  assert.equal(start.getMinutes(), 0);
  assert.equal(start.getSeconds(), 0);
  assert.equal(start.getMilliseconds(), 0);
  assert.equal(end.getTime(), now.getTime());
});

test('date strings match the plugin parser and drop milliseconds', () => {
  const date = new Date(Date.UTC(2026, 11, 11, 17, 2, 3, 456));
  assert.equal(toHealthDate(date), '2026-12-11T17:02:03Z');
  assert.doesNotMatch(toHealthDate(date), /\./);
});

test('query builds SUM for totals and RAW for latest samples', () => {
  const window = { start: new Date(2026, 11, 11), end: new Date(2026, 11, 11, 12) };
  const steps = healthQueryParameters(metricByKey('steps'), window);
  assert.equal(steps.Variable, 'STEPS');
  assert.equal(steps.OperationType, 'SUM');
  assert.equal(steps.AdvancedQueryResultType, 'RAW_DATA');
  assert.equal(steps.TimeUnit, 'DAY');

  const heart = healthQueryParameters(metricByKey('heart_rate'), window);
  assert.equal(heart.OperationType, 'RAW');
});

test('blocks parse through the plugin double-encoding', () => {
  const nested = {
    results: JSON.stringify({ results: [{ values: [100] }, { values: [50] }] }),
  };
  assert.equal(parseBlocks(nested).length, 2);
  assert.equal(parseBlocks({ results: JSON.stringify([{ values: [1] }]) }).length, 1);
  assert.deepEqual(parseBlocks(null), []);
  assert.deepEqual(parseBlocks({ results: 'not json' }), []);
  assert.deepEqual(parseBlocks({ results: JSON.stringify({ results: [{ nope: 1 }] }) }), []);
});

test('sum and latest reductions are correct', () => {
  const sumResponse = {
    results: JSON.stringify({ results: [{ values: [100] }, { values: [50, 25] }] }),
  };
  assert.equal(reduceMetricValue(metricByKey('steps'), sumResponse), 175);

  const latestResponse = {
    results: JSON.stringify({ results: [{ values: [60, 70] }, { values: [81] }] }),
  };
  assert.equal(reduceMetricValue(metricByKey('heart_rate'), latestResponse), 81);
  assert.equal(reduceMetricValue(metricByKey('heart_rate'), { results: '[]' }), null);
});

test('the Play Services payload is treated as an error, not data', () => {
  const payload = {
    results: JSON.stringify({
      first: 'OS-PLUG-HLFT-0301',
      second: 'Health connect is not available',
    }),
  };
  const error = pluginPayloadError(payload);
  assert.equal(error.code, 'OS-PLUG-HLFT-0301');
  assert.equal(classifyHealthError(error.code), 'unavailable');
  assert.equal(pluginPayloadError({ results: '[]' }), null);
});

test('foreground syncs are throttled, manual ones are not', () => {
  const now = 1_800_000_000_000;
  assert.equal(shouldSkipSync({ reason: 'manual', nowMs: now, lastSyncAtMs: now - 1000 }), false);
  assert.equal(shouldSkipSync({ reason: 'foreground', nowMs: now, lastSyncAtMs: now - 5 * 60 * 1000 }), true);
  assert.equal(shouldSkipSync({ reason: 'foreground', nowMs: now, lastSyncAtMs: now - 20 * 60 * 1000 }), false);
  assert.equal(shouldSkipSync({ reason: 'foreground', nowMs: now, lastSyncAtMs: null }), false);
});

test('merge writes synced fields with sources', () => {
  const { payload, applied } = mergeHealthLog({
    existing: { date: '2026-12-11', sources: { sleep_duration_hours: HC } },
    incoming: { steps: 8000, sleep_duration_hours: 7 },
  });
  assert.deepEqual(applied, { steps: 8000, sleep_duration_hours: 7 });
  assert.equal(payload.steps, 8000);
  assert.equal(payload.sources.steps, HC);
  assert.equal(payload.sources.sleep_duration_hours, HC);
});

test('merge never overwrites a manual field, including legacy steps', () => {
  const manual = mergeHealthLog({
    existing: { sources: { steps: MANUAL, sleep_duration_hours: HC } },
    incoming: { steps: 8000, sleep_duration_hours: 7 },
  });
  assert.deepEqual(manual.applied, { sleep_duration_hours: 7 });
  assert.equal(manual.payload.steps, undefined);
  assert.equal(manual.payload.sources.steps, MANUAL);

  const legacy = mergeHealthLog({
    existing: { steps_source: MANUAL },
    incoming: { steps: 8000 },
  });
  assert.equal(legacy.payload, null);
});

test('merge allows overwriting an existing health-sourced value', () => {
  const { payload } = mergeHealthLog({
    existing: { steps: 3000, sources: { steps: HC } },
    incoming: { steps: 8000 },
  });
  assert.equal(payload.steps, 8000);
});

test('weight documents use a deterministic id and canonical kg', () => {
  assert.equal(healthWeightDocId('2026-12-11'), '2026-12-11_hc');
  assert.deepEqual(healthWeightPayload(74.2, '2026-12-11'), {
    value: 74.2,
    unit: 'kg',
    source: HC,
    date: '2026-12-11',
  });
  assert.equal(isHealthSourcedDoc({ source: HC }), true);
  assert.equal(isHealthSourcedDoc({}), false);
});

test('error codes map to per-metric states', () => {
  assert.equal(classifyHealthError('OS-PLUG-HLFT-0113'), 'denied');
  assert.equal(classifyHealthError('OS-PLUG-HLFT-0117'), 'denied');
  assert.equal(classifyHealthError('OS-PLUG-HLFT-0101'), 'denied');
  assert.equal(classifyHealthError('OS-PLUG-HLFT-0302'), 'unavailable');
  assert.equal(classifyHealthError('OS-PLUG-HLFT-0401'), 'misconfigured');
  assert.equal(classifyHealthError('OS-PLUG-HLFT-0114'), 'error');
  assert.equal(classifyHealthError(undefined), 'error');
});

test('a foreground HealthKit sync keeps iOS as the profile platform', async () => {
  let profile
  await syncHealth({
    platform: 'ios', reason: 'foreground', readMetric: fullReader({ steps: 2000 }),
    writeHealthLog: async () => {}, updateUser: async (patch) => { profile = patch },
  });
  assert.equal(profile.health_sync_platform, 'ios');
});

function fullReader(values) {
  return async (metric) => ({ ok: true, value: values[metric.key] });
}

test('a full sync writes values, weight and the user stamp in order', async () => {
  const events = [];
  let logPayload = null;
  let weightPayload = null;
  let userUpdates = null;
  const now = new Date(2026, 11, 11, 17, 0, 0);

  const result = await syncHealth({
    now,
    reason: 'manual',
    metrics: syncableMetrics(),
    existingLog: {},
    readMetric: fullReader({
      steps: 8000,
      distance: 3200,
      heart_rate: 72,
      sleep: 420,
      spo2: 97,
      weight: 74.2,
    }),
    writeHealthLog: async (date, payload) => {
      events.push('log');
      logPayload = { date, payload };
    },
    writeWeight: async (docId, payload) => {
      events.push('weight');
      weightPayload = { docId, payload };
    },
    updateUser: async (updates) => {
      events.push('user');
      userUpdates = updates;
    },
  });

  assert.equal(result.status, 'written');
  assert.equal(result.date, '2026-12-11');
  assert.equal(logPayload.date, '2026-12-11');
  assert.equal(logPayload.payload.steps, 8000);
  assert.equal(logPayload.payload.distance_km, 3.2);
  assert.equal(logPayload.payload.heart_rate_current, 72);
  assert.equal(logPayload.payload.sleep_duration_hours, 7);
  assert.equal(logPayload.payload.spo2, 97);
  assert.equal(logPayload.payload.sources.steps, HC);
  assert.equal(weightPayload.docId, '2026-12-11_hc');
  assert.equal(weightPayload.payload.value, 74.2);
  assert.deepEqual(events, ['log', 'weight', 'user']);
  assert.equal(userUpdates.health_sync_platform, 'android');
  assert.ok(userUpdates.health_last_sync_at instanceof Date);
});

test('partial grants write only the allowed metrics', async () => {
  let logPayload = null;
  const result = await syncHealth({
    reason: 'manual',
    readMetric: async (metric) => {
      if (metric.key === 'sleep') {
        return { ok: false, code: 'OS-PLUG-HLFT-0113' };
      }
      return { ok: true, value: { steps: 5000, distance: 2000, heart_rate: 70, spo2: 98, weight: 70 }[metric.key] };
    },
    writeHealthLog: async (_date, payload) => {
      logPayload = payload;
    },
    writeWeight: async () => {},
    updateUser: async () => {},
  });

  assert.equal(result.metricStates.sleep, 'denied');
  assert.equal(result.metricStates.steps, 'granted');
  assert.equal(logPayload.sleep_duration_hours, undefined);
  assert.equal(logPayload.steps, 5000);
});

test('out-of-range readings are dropped, never written', async () => {
  let logPayload = null;
  const result = await syncHealth({
    reason: 'manual',
    readMetric: async (metric) => {
      if (metric.key === 'steps') return { ok: true, value: 250000 };
      if (metric.key === 'spo2') return { ok: true, value: 12 };
      return { ok: false, code: 'OS-PLUG-HLFT-0113' };
    },
    writeHealthLog: async (_date, payload) => {
      logPayload = payload;
    },
    writeWeight: async () => {},
    updateUser: async () => {},
  });

  assert.equal(result.status, 'empty');
  assert.equal(result.metricStates.steps, 'no_data');
  assert.equal(result.metricStates.spo2, 'no_data');
  assert.equal(logPayload, null);
});

test('manual values are kept and labelled', async () => {
  let logPayload = null;
  const result = await syncHealth({
    reason: 'manual',
    existingLog: { sources: { steps: MANUAL } },
    readMetric: async (metric) =>
      ({ ok: true, value: metric.key === 'steps' ? 9000 : null }),
    writeHealthLog: async (_date, payload) => {
      logPayload = payload;
    },
    writeWeight: async () => {},
    updateUser: async () => {},
  });

  assert.equal(result.status, 'empty');
  assert.equal(result.metricStates.steps, 'manual_kept');
  assert.equal(logPayload, null);
});

test('manual values stay while other metrics sync', async () => {
  let logPayload = null;
  const result = await syncHealth({
    reason: 'manual',
    existingLog: { sources: { steps: MANUAL } },
    readMetric: async (metric) =>
      ({ ok: true, value: metric.key === 'steps' ? 9000 : metric.key === 'sleep' ? 480 : null }),
    writeHealthLog: async (_date, payload) => {
      logPayload = payload;
    },
    writeWeight: async () => {},
    updateUser: async () => {},
  });

  assert.equal(result.metricStates.steps, 'manual_kept');
  assert.equal(result.metricStates.sleep, 'granted');
  assert.equal(logPayload.steps, undefined);
  assert.equal(logPayload.sleep_duration_hours, 8);
});

test('throttled foreground sync does nothing at all', async () => {
  const now = new Date(2026, 11, 11, 17, 0, 0);
  let readCount = 0;
  const result = await syncHealth({
    now,
    reason: 'foreground',
    lastSyncAtMs: now.getTime() - 2 * 60 * 1000,
    readMetric: async () => {
      readCount += 1;
      return { ok: true, value: 1000 };
    },
    writeHealthLog: async () => assert.fail('must not write'),
    writeWeight: async () => assert.fail('must not write'),
    updateUser: async () => assert.fail('must not update'),
  });

  assert.equal(result.status, 'skipped');
  assert.equal(result.reason, 'throttled');
  assert.equal(readCount, 0);
});

test('a rejected read is classified, not thrown', async () => {
  const result = await syncHealth({
    reason: 'manual',
    readMetric: async () => {
      const error = new Error('no permission');
      error.code = 'OS-PLUG-HLFT-0113';
      throw error;
    },
    writeHealthLog: async () => assert.fail('must not write'),
    writeWeight: async () => assert.fail('must not write'),
    updateUser: async () => assert.fail('must not update'),
  });

  // No read succeeded, so this is not an empty sync: access is unavailable.
  assert.equal(result.status, 'unavailable');
  assert.ok(Object.values(result.metricStates).every((state) => state === 'denied'));
});

test('missing Health Connect on every metric reports unavailable, not empty', async () => {
  const result = await syncHealth({
    reason: 'manual',
    readMetric: async () => ({ ok: false, code: 'OS-PLUG-HLFT-0301' }),
    writeHealthLog: async () => assert.fail('must not write'),
    writeWeight: async () => assert.fail('must not write'),
    updateUser: async () => assert.fail('must not update'),
  });

  assert.equal(result.status, 'unavailable');
  assert.ok(Object.values(result.metricStates).every((state) => state === 'unavailable'));
});

test('no data today leaves fields untouched instead of writing 0', async () => {
  const result = await syncHealth({
    reason: 'manual',
    readMetric: async () => ({ ok: true, value: null }),
    writeHealthLog: async () => assert.fail('must not write'),
    writeWeight: async () => assert.fail('must not write'),
    updateUser: async () => assert.fail('must not update'),
  });

  assert.equal(result.status, 'empty');
  assert.ok(Object.values(result.metricStates).every((state) => state === 'no_data'));
});

test('sync requires a reader', async () => {
  await assert.rejects(() => syncHealth({ reason: 'manual' }), /readMetric/);
});

test('account consent must exist independently of a device flag or provider preference', () => {
  assert.equal(hasHealthConnection(null), false);
  assert.equal(hasHealthConnection({ health_sources: ['apple'], health_metrics: { steps: 'denied' } }), false);
  assert.equal(hasHealthConnection({ health_connected_at: new Date() }), true);
  assert.equal(hasHealthConnection({ health_metrics: { steps: 'granted' } }), true);
});

test('manual edits mark only the edited metrics and do not replay a synced snapshot', () => {
  const date = '2026-01-01';
  assert.equal(manualHealthPatch({}, date), null);
  assert.deepEqual(manualHealthPatch({ steps: 5400, floors: 3 }, date), {
    steps: 5400, floors: 3, date, sources: { steps: 'manual' },
  });
  assert.deepEqual(manualHealthPatch({ sleep_quality: 4 }, date), { sleep_quality: 4, date });
});

test('mixed kg/lb history uses one display unit without changing stored data', () => {
  const reading = { value: 70, unit: 'kg' };
  const converted = displayWeight(reading, 'lbs');
  assert.deepEqual(converted, { value: 154.3, unit: 'lbs' });
  assert.deepEqual(displayWeight(converted, 'kg'), reading);
  assert.equal(displayWeight(reading, 'kg').value, 70);
});
