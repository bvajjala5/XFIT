import test from 'node:test';
import assert from 'node:assert/strict';
import { HEALTH_METRICS, metricByKey, syncableMetrics } from './healthMetrics.js';
import {
  iosDataTypeForMetric,
  iosReadTypes,
  reduceIosAggregated,
  reduceIosSamples,
} from './healthkit.js';

test('metric keys map to unified health data types', () => {
  assert.equal(iosDataTypeForMetric(metricByKey('steps')), 'steps');
  assert.equal(iosDataTypeForMetric(metricByKey('heart_rate')), 'heartRate');
  assert.equal(iosDataTypeForMetric(metricByKey('spo2')), 'oxygenSaturation');
  assert.equal(iosDataTypeForMetric(metricByKey('weight')), 'weight');
  assert.equal(iosDataTypeForMetric(metricByKey('calories')), null);
  assert.equal(iosDataTypeForMetric(null), null);
});

test('authorization types cover exactly the enabled metrics', () => {
  assert.deepEqual(iosReadTypes(syncableMetrics()), [
    'steps',
    'distance',
    'heartRate',
    'sleep',
    'oxygenSaturation',
    'weight',
  ]);
});

test('sum metrics total every sample', () => {
  const steps = metricByKey('steps');
  assert.equal(
    reduceIosSamples(steps, [{ value: 1200 }, { value: 800 }, { value: 'oops' }, { value: 50 }]),
    2050,
  );
  assert.equal(reduceIosSamples(steps, []), null);
  assert.equal(reduceIosSamples(steps, [{ value: 'oops' }]), null);
});

test('latest metrics take the most recently ended sample', () => {
  const hr = metricByKey('heart_rate');
  assert.equal(
    reduceIosSamples(hr, [
      { value: 70, endDate: '2026-12-15T08:00:00Z' },
      { value: 82, endDate: '2026-12-15T09:30:00Z' },
      { value: 75, endDate: '2026-12-15T09:00:00Z' },
    ]),
    82,
  );
  const weight = metricByKey('weight');
  assert.equal(
    reduceIosSamples(weight, [
      { value: 70.5, endDate: '2026-12-15T07:00:00Z' },
      { value: 70.2, endDate: '2026-12-14T07:00:00Z' },
    ]),
    70.5,
  );
});

test('sleep sums asleep-stage minutes and ignores awake/in-bed time', () => {
  const sleep = metricByKey('sleep');
  assert.equal(
    reduceIosSamples(sleep, [
      { value: 30, sleepState: 'inBed' },
      { value: 400, sleepState: 'asleep' },
      { value: 20, sleepState: 'awake' },
      { value: 90, sleepState: 'rem' },
    ]),
    490,
  );
  // Stage breakdown wins over the session total (no double counting).
  assert.equal(
    reduceIosSamples(sleep, [
      {
        value: 500,
        sleepState: 'asleep',
        stages: [
          { stage: 'light', durationMinutes: 300 },
          { stage: 'deep', durationMinutes: 100 },
          { stage: 'rem', durationMinutes: 80 },
          { stage: 'awake', durationMinutes: 20 },
        ],
      },
    ]),
    480,
  );
  assert.equal(reduceIosSamples(sleep, [{ value: 420 }]), 420);
});

test('aggregated buckets sum across buckets', () => {
  assert.equal(
    reduceIosAggregated([
      { value: 3000, values: { sum: 3000 } },
      { value: 2500, values: { sum: 2500 } },
    ]),
    5500,
  );
  assert.equal(reduceIosAggregated([{ value: 123 }]), 123);
  assert.equal(reduceIosAggregated([]), null);
});

test('every enabled metric has an iOS mapping', () => {
  for (const metric of HEALTH_METRICS.filter((m) => m.enabled !== false)) {
    assert.ok(iosDataTypeForMetric(metric), `${metric.key} unmapped`);
  }
});
