// Declarative metric table for the Health Connect sync (release 1.2.0).
//
// Pure data and pure helpers only: this module must never import the native
// plugin or Firestore, so it stays testable in Node and safe on the web build.
//
// Values coming back from @capacitor/health-fitness are in Health Connect's
// native units, confirmed against the plugin's Kotlin source (1.0.4):
//   STEPS               count
//   DISTANCE            metres
//   CALORIES_BURNED     kilocalories, but TOTAL energy (basal + active)
//   HEART_RATE          beats per minute
//   SLEEP               minutes (SUM of SLEEP_DURATION_TOTAL)
//   OXYGEN_SATURATION   percent (0-100)
//   WEIGHT              kilograms

export const HEALTH_CONNECT_SOURCE = 'health_connect';
export const MANUAL_SOURCE = 'manual';

// Foreground syncs are throttled; an explicit "Sync now" bypasses this.
export const HEALTH_SYNC_THROTTLE_MS = 15 * 60 * 1000;

export const HEALTH_PERMISSION_PREFIX = 'android.permission.health.READ_';

function roundTo(value, decimals) {
  if (decimals <= 0) return Math.round(value);
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/**
 * The seven Insights metrics.
 *
 * `kind` decides how the plugin result is reduced:
 *   'sum'    -> add every value in every block (day total)
 *   'latest' -> last value of the last block (most recent sample)
 *
 * `enabled: false` keeps the metric in the table and the UI copy, but out of
 * the permission request and the sync. See `calories` below.
 *
 * `xp` names the XP preview section this metric feeds, or null for biometrics
 * and metrics that must never earn XP.
 */
export const HEALTH_METRICS = Object.freeze([
  {
    key: 'steps',
    label: 'Steps',
    variable: 'STEPS',
    permission: 'android.permission.health.READ_STEPS',
    kind: 'sum',
    field: 'steps',
    unit: 'steps',
    min: 0,
    max: 200000,
    decimals: 0,
    xp: 'steps',
    enabled: true,
    fromNative: (value) => value,
  },
  {
    key: 'distance',
    label: 'Distance',
    variable: 'DISTANCE',
    permission: 'android.permission.health.READ_DISTANCE',
    kind: 'sum',
    field: 'distance_km',
    unit: 'km',
    min: 0,
    max: 500,
    decimals: 2,
    xp: 'distance',
    enabled: true,
    fromNative: (metres) => metres / 1000,
  },
  {
    key: 'calories',
    label: 'Calories burned',
    variable: 'CALORIES_BURNED',
    // The plugin (1.0.4) reads TotalCaloriesBurnedRecord, not
    // ActiveCaloriesBurnedRecord. Total energy includes basal burn, so it
    // cannot feed the "active calories" Insights card or XP without
    // misleading users. Kept disabled until an active-calories source exists;
    // see docs/HEALTH_CONNECT_PLAN.md §4.1.
    permission: 'android.permission.health.READ_TOTAL_CALORIES_BURNED',
    kind: 'sum',
    field: 'calories_burned',
    unit: 'kcal',
    min: 0,
    max: 10000,
    decimals: 0,
    xp: null,
    enabled: false,
    fromNative: (value) => value,
  },
  {
    key: 'heart_rate',
    label: 'Heart rate',
    variable: 'HEART_RATE',
    permission: 'android.permission.health.READ_HEART_RATE',
    kind: 'latest',
    field: 'heart_rate_current',
    unit: 'bpm',
    min: 30,
    max: 250,
    decimals: 0,
    xp: null,
    enabled: true,
    fromNative: (value) => value,
  },
  {
    key: 'sleep',
    label: 'Sleep',
    variable: 'SLEEP',
    permission: 'android.permission.health.READ_SLEEP',
    kind: 'sum',
    field: 'sleep_duration_hours',
    unit: 'hours',
    min: 0,
    max: 24,
    decimals: 2,
    xp: 'sleep',
    enabled: true,
    fromNative: (minutes) => minutes / 60,
  },
  {
    key: 'spo2',
    label: 'Blood oxygen',
    variable: 'OXYGEN_SATURATION',
    permission: 'android.permission.health.READ_OXYGEN_SATURATION',
    kind: 'latest',
    field: 'spo2',
    unit: 'percent',
    min: 50,
    max: 100,
    decimals: 0,
    xp: null,
    enabled: true,
    fromNative: (value) => value,
  },
  {
    key: 'weight',
    label: 'Weight',
    variable: 'WEIGHT',
    permission: 'android.permission.health.READ_WEIGHT',
    kind: 'latest',
    // Weight lives in its own collection, not healthLogs.
    field: null,
    unit: 'kg',
    min: 20,
    max: 500,
    decimals: 2,
    xp: null,
    enabled: true,
    weight: true,
    fromNative: (value) => value,
  },
]);

export function metricByKey(key) {
  return HEALTH_METRICS.find((metric) => metric.key === key) || null;
}

export function syncableMetrics() {
  return HEALTH_METRICS.filter((metric) => metric.enabled !== false);
}

export function metricForField(field) {
  return HEALTH_METRICS.find((metric) => metric.field === field) || null;
}

/**
 * The manifest allowlist the sync-time hook must produce. Never derive this
 * from "everything supported": the guard test compares it to the real
 * AndroidManifest after `cap sync`.
 */
export function expectedHealthPermissions() {
  return syncableMetrics().map((metric) => metric.permission);
}

export function requestCustomPermissions() {
  return syncableMetrics().map((metric) => ({
    Variable: metric.variable,
    AccessType: 'READ',
  }));
}

/**
 * Convert a native value to the stored unit and reject noise.
 * Returns null for missing, non-finite, zero/negative or out-of-range values,
 * so the caller never writes 0 (absence looks like a real reading) or an
 * impossible number.
 */
export function toStorageValue(metric, nativeValue) {
  if (!metric) return null;
  const raw = Number(nativeValue);
  if (!Number.isFinite(raw) || raw <= 0) return null;
  const converted = metric.fromNative ? metric.fromNative(raw) : raw;
  if (!Number.isFinite(converted)) return null;
  const rounded = roundTo(converted, metric.decimals ?? 0);
  if (rounded < metric.min || rounded > metric.max) return null;
  return rounded;
}

/** True when a metric must not be overwritten because the user typed it. */
export function isManualField({ field, sources = {}, legacyStepsSource } = {}) {
  if (!field) return false;
  if (sources[field] === MANUAL_SOURCE) return true;
  // Earlier groundwork wrote steps_source on the document itself.
  return field === 'steps' && sources.steps == null && legacyStepsSource === MANUAL_SOURCE;
}
