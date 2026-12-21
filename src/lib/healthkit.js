// Pure HealthKit mapping/reduction for the iOS health sync branch.
//
// The sync pipeline (healthSync.js) consumes one reduced native-unit
// number per metric — the same units the Android Health Connect plugin
// returns (steps count, metres, bpm, sleep minutes, % SpO2, kg) — so
// these helpers translate Capgo Health (HealthKit) samples/aggregates
// into exactly that, with no platform or plugin imports (unit-tested).

export const IOS_DATA_TYPE_BY_METRIC = Object.freeze({
  steps: 'steps',
  distance: 'distance',
  heart_rate: 'heartRate',
  sleep: 'sleep',
  spo2: 'oxygenSaturation',
  weight: 'weight',
});

export function iosDataTypeForMetric(metric) {
  return metric ? IOS_DATA_TYPE_BY_METRIC[metric.key] || null : null;
}

/** Read types to request authorization for, from the enabled metrics. */
export function iosReadTypes(metrics = []) {
  const types = [];
  for (const metric of metrics || []) {
    const type = iosDataTypeForMetric(metric);
    if (type && !types.includes(type)) types.push(type);
  }
  return types;
}

const ASLEEP_STATES = new Set(['asleep', 'rem', 'deep', 'light']);

function finiteNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

/**
 * Reduce aggregated buckets (queryAggregated) to one native-unit total.
 * Each bucket carries the requested aggregation in `values.sum`
 * (falling back to the bucket's headline `value`).
 */
export function reduceIosAggregated(samples = []) {
  let total = 0;
  let seen = false;
  for (const sample of samples || []) {
    const value = finiteNumber(sample?.values?.sum ?? sample?.value);
    if (value != null) {
      total += value;
      seen = true;
    }
  }
  return seen ? total : null;
}

/**
 * Reduce raw HealthKit samples to one native-unit number, mirroring the
 * Android reduction in healthSync.reduceMetricValue:
 *   kind 'sum'    -> total of every sample (sleep: asleep minutes only)
 *   kind 'latest' -> value of the most recently ended sample
 * Returns null when nothing usable is present.
 */
export function reduceIosSamples(metric, samples = []) {
  if (!metric || !Array.isArray(samples) || samples.length === 0) return null;

  if (metric.key === 'sleep') {
    let total = 0;
    let seen = false;
    for (const sample of samples) {
      if (Array.isArray(sample?.stages) && sample.stages.length > 0) {
        for (const stage of sample.stages) {
          if (!ASLEEP_STATES.has(stage?.stage)) continue;
          const minutes = finiteNumber(stage.durationMinutes);
          if (minutes != null) {
            total += minutes;
            seen = true;
          }
        }
      } else if (!sample?.sleepState || ASLEEP_STATES.has(sample.sleepState)) {
        const minutes = finiteNumber(sample?.value);
        if (minutes != null) {
          total += minutes;
          seen = true;
        }
      }
    }
    return seen ? total : null;
  }

  if (metric.kind === 'latest') {
    let best = null;
    let bestTime = -Infinity;
    for (const sample of samples) {
      const value = finiteNumber(sample?.value);
      if (value == null) continue;
      const parsed = Date.parse(sample.endDate || sample.startDate || '');
      const time = Number.isFinite(parsed) ? parsed : 0;
      if (time >= bestTime) {
        bestTime = time;
        best = value;
      }
    }
    return best;
  }

  let total = 0;
  let seen = false;
  for (const sample of samples) {
    const value = finiteNumber(sample?.value);
    if (value != null) {
      total += value;
      seen = true;
    }
  }
  return seen ? total : null;
}
