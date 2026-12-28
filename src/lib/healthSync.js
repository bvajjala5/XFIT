// Health Connect sync orchestration (release 1.2.0).
//
// Split in two:
//   - pure helpers (day window, parsing, merge, throttle) that run in Node tests
//   - `syncHealth`, which takes its reads/writes as injected functions so the
//     whole flow can be tested without native code or Firestore.
//
// The Firestore/native wiring lives in `healthSyncRunner.js`.

import {
  HEALTH_CONNECT_SOURCE,
  MANUAL_SOURCE,
  HEALTH_SYNC_THROTTLE_MS,
  isManualField,
  syncableMetrics,
  toStorageValue,
} from './healthMetrics.js';
const DATE_KEY_FORMATTER = new Intl.DateTimeFormat('en-CA');

// Fields the health sync may write. Editing one by hand marks it manual for
// the rest of the day, so the next sync leaves it alone.
const MANUAL_TRACKED_FIELDS = [
  'steps',
  'distance_km',
  'calories_burned',
  'heart_rate_current',
  'heart_rate_resting',
  'heart_rate_max',
  'sleep_duration_hours',
  'spo2',
];

export function manualHealthPatch(edits, date) {
  const changes = Object.entries(edits).filter(([, value]) => value != null);
  if (!changes.length) return null;
  const patch = { ...Object.fromEntries(changes), date };
  for (const [field] of changes) {
    if (!MANUAL_TRACKED_FIELDS.includes(field)) continue;
    patch.sources ??= {};
    patch.sources[field] = MANUAL_SOURCE;
  }
  return patch;
}

export function displayWeight(log, unit) {
  if (!log.unit || log.unit === unit) return log;
  const value = log.unit === 'kg' ? log.value / 0.45359237 : log.value * 0.45359237;
  return { ...log, value: Math.round(value * 10) / 10, unit };
}

export function hasHealthConnection(profile) {
  return Boolean(profile?.health_connected_at) ||
    Object.values(profile?.health_metrics || {}).some(state => state === 'granted');
}

/** Local calendar date as yyyy-mm-dd, matching the rest of the app. */
export function localDateKey(date = new Date()) {
  return DATE_KEY_FORMATTER.format(date);
}

/**
 * The local day the sync covers: from local midnight to now.
 *
 * Calendar arithmetic, never `now - 24h`, so a DST day is 23 or 25 hours and
 * the boundary still lands on local midnight.
 */
export function localDayWindow(now = new Date()) {
  const end = now instanceof Date ? now : new Date(now);
  const start = new Date(
    end.getFullYear(),
    end.getMonth(),
    end.getDate(),
    0,
    0,
    0,
    0,
  );
  return { start, end };
}

/**
 * The plugin's native date parser only accepts `yyyy-MM-dd'T'HH:mm:ssZ` with
 * no fractional seconds.
 */
export function toHealthDate(date) {
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

export function healthQueryParameters(metric, { start, end }) {
  return {
    Variable: metric.variable,
    StartDate: toHealthDate(start),
    EndDate: toHealthDate(end),
    TimeUnit: 'DAY',
    TimeUnitLength: 1,
    // The plugin supports SUM/MIN/MAX/AVERAGE/RAW, never LAST.
    OperationType: metric.kind === 'latest' ? 'RAW' : 'SUM',
    AdvancedQueryReturnType: 'ALL_DATA',
    // Without RAW_DATA the plugin returns no blocks at all.
    AdvancedQueryResultType: 'RAW_DATA',
  };
}

export function parsePluginJson(value) {
  if (value == null) return null;
  if (typeof value === 'object') return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

/**
 * Every plugin success is `{ results: "<json string>" }`. The JSON is either a
 * list of blocks or `{ results: [blocks] }`.
 */
export function parseBlocks(response) {
  const outer = parsePluginJson(response);
  if (!outer) return [];
  const inner = parsePluginJson(outer.results ?? outer);
  const blocks = Array.isArray(inner)
    ? inner
    : Array.isArray(inner?.results)
      ? inner.results
      : [];
  return blocks.filter((block) => block && Array.isArray(block.values));
}

/**
 * The Play Services availability check resolves (not rejects) with
 * `{ results: '{"first":"OS-PLUG-HLFT-0301",...}' }`.
 */
export function pluginPayloadError(response) {
  const outer = parsePluginJson(response);
  const inner = parsePluginJson(outer?.results ?? outer);
  if (inner && typeof inner === 'object' && !Array.isArray(inner) && inner.first) {
    return { code: inner.first, message: inner.second || '' };
  }
  return null;
}

/** Reduce a plugin response to one native-unit number, or null. */
export function reduceMetricValue(metric, response) {
  const blocks = parseBlocks(response);
  if (!blocks.length) return null;

  if (metric.kind === 'latest') {
    for (let index = blocks.length - 1; index >= 0; index -= 1) {
      const values = blocks[index].values;
      if (values?.length) {
        const last = Number(values[values.length - 1]);
        return Number.isFinite(last) ? last : null;
      }
    }
    return null;
  }

  let total = 0;
  let seen = false;
  for (const block of blocks) {
    for (const value of block.values) {
      const number = Number(value);
      if (Number.isFinite(number)) {
        total += number;
        seen = true;
      }
    }
  }
  return seen ? total : null;
}

/** 15-minute foreground throttle; an explicit "Sync now" bypasses it. */
export function shouldSkipSync({
  reason = 'foreground',
  nowMs = Date.now(),
  lastSyncAtMs = null,
  throttleMs = HEALTH_SYNC_THROTTLE_MS,
} = {}) {
  if (reason === 'manual') return false;
  if (!lastSyncAtMs) return false;
  return nowMs - lastSyncAtMs < throttleMs;
}

/**
 * Merge synced values into today's log without ever overwriting a field the
 * user typed. Returns `payload: null` when nothing may be written.
 */
export function mergeHealthLog({ existing = {}, incoming = {} } = {}) {
  const sources = { ...(existing.sources || {}) };
  const applied = {};

  for (const [field, value] of Object.entries(incoming)) {
    if (value == null) continue;
    if (
      isManualField({
        field,
        sources,
        legacyStepsSource: existing.steps_source,
      })
    ) {
      continue;
    }
    applied[field] = value;
    sources[field] = HEALTH_CONNECT_SOURCE;
  }

  if (!Object.keys(applied).length) return { payload: null, applied };
  return { payload: { ...applied, sources }, applied };
}

export function healthWeightDocId(date) {
  return `${date}_hc`;
}

export function healthWeightPayload(valueKg, date) {
  return {
    value: valueKg,
    unit: 'kg',
    source: HEALTH_CONNECT_SOURCE,
    date,
  };
}

export function isHealthSourcedDoc(doc) {
  return doc?.source === HEALTH_CONNECT_SOURCE;
}

/**
 * Map plugin error codes to a per-metric state.
 * 113/117/101: this metric is not granted. 301-303: Health Connect missing.
 */
export function classifyHealthError(code) {
  // Capacitor's own "plugin not present / not implemented" code.
  if (String(code ?? '').toUpperCase() === 'UNIMPLEMENTED') return 'unavailable';
  const suffix = String(code ?? '').split('-').pop();
  const numeric = Number(suffix);
  if ([101, 113, 117].includes(numeric)) return 'denied';
  if ([301, 302, 303].includes(numeric)) return 'unavailable';
  if (numeric === 401) return 'misconfigured';
  return 'error';
}

export const HEALTH_STATUS_COPY = Object.freeze({
  granted: 'Connected',
  denied: 'Not allowed',
  unavailable: 'Health Connect not available',
  misconfigured: 'Health Connect is not configured',
  no_data: 'No data today',
  manual: 'Manual entry kept',
  error: 'Could not read',
});

/**
 * Run one sync.
 *
 * @param {object} options
 * @param {Date}   [options.now]
 * @param {'manual'|'foreground'} [options.reason]
 * @param {number|null} [options.lastSyncAtMs]
 * @param {Array}  [options.metrics]        defaults to the enabled table
 * @param {object} [options.existingLog]    today's healthLogs document
 * @param {(metric, window) => Promise<{ok:boolean,value?:number,code?:string}>} options.readMetric
 * @param {(date, payload) => Promise<void>} [options.writeHealthLog]
 * @param {(docId, payload) => Promise<void>} [options.writeWeight]
 * @param {(updates) => Promise<void>} [options.updateUser]
 */
export async function syncHealth({
  platform = 'android',
  now = new Date(),
  reason = 'manual',
  lastSyncAtMs = null,
  throttleMs = HEALTH_SYNC_THROTTLE_MS,
  metrics = syncableMetrics(),
  existingLog = {},
  readMetric,
  writeHealthLog,
  writeWeight,
  updateUser,
} = {}) {
  const date = localDateKey(now);

  if (typeof readMetric !== 'function') {
    throw new Error('syncHealth requires a readMetric function');
  }

  if (shouldSkipSync({ reason, nowMs: now.getTime(), lastSyncAtMs, throttleMs })) {
    return { status: 'skipped', reason: 'throttled', date, metricStates: {} };
  }

  if (!metrics.length) {
    return { status: 'skipped', reason: 'no_metrics', date, metricStates: {} };
  }

  const window = localDayWindow(now);
  const incoming = {};
  const metricStates = {};
  let weight = null;

  for (const metric of metrics) {
    let result;
    try {
      result = await readMetric(metric, window);
    } catch (error) {
      metricStates[metric.key] = classifyHealthError(error?.code);
      continue;
    }

    if (!result || result.ok === false) {
      metricStates[metric.key] = classifyHealthError(result?.code);
      continue;
    }

    const value = toStorageValue(metric, result.value);
    if (value == null) {
      metricStates[metric.key] = 'no_data';
      continue;
    }

    if (metric.weight) {
      weight = value;
      metricStates[metric.key] = 'granted';
      continue;
    }

    if (
      isManualField({
        field: metric.field,
        sources: existingLog.sources || {},
        legacyStepsSource: existingLog.steps_source,
      })
    ) {
      metricStates[metric.key] = 'manual_kept';
      continue;
    }

    incoming[metric.field] = value;
    metricStates[metric.key] = 'granted';
  }

  const { payload, applied } = mergeHealthLog({ existing: existingLog, incoming });

  // Manual precedence can swallow every metric for the day.
  if (!payload && weight == null) {
    // No successful read at all (every metric denied/unavailable/error)
    // is not "nothing new": Health Connect is missing, unconfigured, or
    // access was revoked. Report it distinctly so the UI does not present
    // a failed sync as an empty-but-fine one.
    const anySuccessfulRead = Object.values(metricStates).some(
      (state) => state === 'no_data' || state === 'manual_kept',
    );
    if (!anySuccessfulRead) {
      return { status: 'unavailable', date, metricStates, applied, weight: null };
    }
    return { status: 'empty', date, metricStates, applied, weight: null };
  }

  if (payload && typeof writeHealthLog === 'function') {
    await writeHealthLog(date, payload);
  }
  if (weight != null && typeof writeWeight === 'function') {
    await writeWeight(healthWeightDocId(date), healthWeightPayload(weight, date));
  }

  // Only stamp the user document after the writes resolve.
  if (typeof updateUser === 'function') {
    await updateUser({
      health_last_sync_at: new Date(now),
      health_sync_platform: platform,
    });
  }

  return { status: 'written', date, metricStates, applied, weight };
}
