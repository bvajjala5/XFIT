import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HEALTH_CONNECT_SOURCE,
  HEALTH_METRICS,
  MANUAL_SOURCE,
  expectedHealthPermissions,
  isManualField,
  metricByKey,
  requestCustomPermissions,
  syncableMetrics,
  toStorageValue,
} from './healthMetrics.js';

test('metric table covers the seven Insights metrics, six enabled', () => {
  assert.equal(HEALTH_METRICS.length, 7);
  assert.deepEqual(
    HEALTH_METRICS.map((metric) => metric.key),
    ['steps', 'distance', 'calories', 'heart_rate', 'sleep', 'spo2', 'weight'],
  );
  assert.deepEqual(
    syncableMetrics().map((metric) => metric.key),
    ['steps', 'distance', 'heart_rate', 'sleep', 'spo2', 'weight'],
  );
});

test('calories stay disabled because the plugin reads total, not active', () => {
  const calories = metricByKey('calories');
  assert.equal(calories.enabled, false);
  assert.equal(calories.permission, 'android.permission.health.READ_TOTAL_CALORIES_BURNED');
  assert.equal(calories.xp, null);
});

test('permission allowlist matches the enabled metrics', () => {
  assert.deepEqual(expectedHealthPermissions(), [
    'android.permission.health.READ_STEPS',
    'android.permission.health.READ_DISTANCE',
    'android.permission.health.READ_HEART_RATE',
    'android.permission.health.READ_SLEEP',
    'android.permission.health.READ_OXYGEN_SATURATION',
    'android.permission.health.READ_WEIGHT',
  ]);
  assert.ok(!expectedHealthPermissions().includes('android.permission.health.READ_TOTAL_CALORIES_BURNED'));
});

test('runtime request asks for reads only, never groups', () => {
  const permissions = requestCustomPermissions();
  assert.equal(permissions.length, 6);
  assert.ok(permissions.every((entry) => entry.AccessType === 'READ'));
  assert.ok(permissions.every((entry) => typeof entry.Variable === 'string'));
});

test('native units convert to stored units', () => {
  assert.equal(toStorageValue(metricByKey('steps'), 8450), 8450);
  assert.equal(toStorageValue(metricByKey('distance'), 1500), 1.5);
  assert.equal(toStorageValue(metricByKey('distance'), 1234.567), 1.23);
  assert.equal(toStorageValue(metricByKey('sleep'), 450), 7.5);
  assert.equal(toStorageValue(metricByKey('heart_rate'), 72), 72);
  assert.equal(toStorageValue(metricByKey('spo2'), 98), 98);
  assert.equal(toStorageValue(metricByKey('weight'), 74.25), 74.25);
});

test('impossible or absent readings are rejected, never stored as 0', () => {
  assert.equal(toStorageValue(metricByKey('steps'), 0), null);
  assert.equal(toStorageValue(metricByKey('steps'), null), null);
  assert.equal(toStorageValue(metricByKey('steps'), Number.NaN), null);
  assert.equal(toStorageValue(metricByKey('steps'), -10), null);
  assert.equal(toStorageValue(metricByKey('steps'), 250000), null);
  assert.equal(toStorageValue(metricByKey('spo2'), 12), null);
  // A fraction rather than a percent must not be misread as 0.98%.
  assert.equal(toStorageValue(metricByKey('spo2'), 0.98), null);
  assert.equal(toStorageValue(metricByKey('heart_rate'), 20), null);
  assert.equal(toStorageValue(metricByKey('sleep'), 1500), null);
  assert.equal(toStorageValue(metricByKey('weight'), 5), null);
});

test('manual precedence recognises current and legacy fields', () => {
  assert.equal(
    isManualField({ field: 'steps', sources: { steps: MANUAL_SOURCE } }),
    true,
  );
  assert.equal(
    isManualField({ field: 'steps', sources: {}, legacyStepsSource: MANUAL_SOURCE }),
    true,
  );
  assert.equal(
    isManualField({
      field: 'steps',
      sources: { steps: HEALTH_CONNECT_SOURCE },
      legacyStepsSource: MANUAL_SOURCE,
    }),
    false,
  );
  assert.equal(isManualField({ field: 'sleep', sources: {} }), false);
  assert.equal(isManualField({ field: null, sources: {} }), false);
});
