// ESM port of functions/src/xpEngine.js for the Cloudflare Worker runtime
// (Option B: no Blaze plan). The two implementations are kept identical by
// src/lib/xpEngineParity.test.mjs — if you change arithmetic here, change
// functions/src/xpEngine.js too and keep parity green.
// Pure XP arithmetic for the server ledger (no Firebase imports, so it is
// unit-testable in plain Node and importable from the repo parity test).
//
// Health-section formulas MUST stay identical to src/lib/xpPreview.js —
// src/lib/xpEngineParity.test.mjs compares both implementations over a
// fixture matrix and fails CI on drift. Workout XP follows the approved
// formula: round(20 * completionRatio), 0 under 60s or below 25% ratio,
// with the ratio cross-checked against logged sets when both are present.

const HEALTH_CONNECT_SOURCE = 'health_connect';

const XP_SECTION_CAPS = Object.freeze({
  steps: 20,
  distance: 20,
  calories: 20,
  sleep: 5,
});
const HEALTH_DAILY_CAP = 60;
const DAILY_CAP = 100;
const WORKOUT_XP_BASE = 20;
const WORKOUT_MIN_SECONDS = 60;
const WORKOUT_MIN_RATIO = 0.25;
const MAX_DURATION_SECONDS = 4 * 60 * 60;

function finitePositive(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : 0;
}

function clamp01(value) {
  return Math.min(1, Math.max(0, value));
}

function coerceMs(value) {
  if (value == null) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.getTime();
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'object') {
    if (typeof value.toDate === 'function') {
      const date = value.toDate();
      return date instanceof Date && !Number.isNaN(date.getTime()) ? date.getTime() : null;
    }
    if (Number.isFinite(value.seconds)) {
      return value.seconds * 1000 + Math.floor((value.nanoseconds || 0) / 1_000_000);
    }
  }
  const parsed = new Date(value).getTime();
  return Number.isNaN(parsed) ? null : parsed;
}

// --- Absolute section totals (parity with xpPreview.js) -------------------

function stepsXpTotal(steps) {
  return Math.min(XP_SECTION_CAPS.steps, Math.floor(finitePositive(steps) / 1000));
}

function distanceXpTotal(distanceKm) {
  return Math.min(XP_SECTION_CAPS.distance, Math.floor(finitePositive(distanceKm)));
}

function caloriesXpTotal(calories) {
  return Math.min(XP_SECTION_CAPS.calories, Math.floor(finitePositive(calories) / 50));
}

function sleepXpTotal(hours, goalHours = 8) {
  const slept = finitePositive(hours);
  const goal = finitePositive(goalHours) || 8;
  if (slept <= 0) return 0;
  return Math.abs(slept - goal) <= 1 ? XP_SECTION_CAPS.sleep : 0;
}

// --- Workout XP ------------------------------------------------------------

function sanitizeSignature(value) {
  const text = String(value || '').trim().toLowerCase();
  return text.slice(0, 32);
}

function computeWorkoutXp(log = {}, { nowMs = Date.now() } = {}) {
  const duration = Number(log.duration_seconds ?? log.duration ?? log.elapsed ?? 0);
  const durationBucket = Math.floor(finitePositive(duration) / 60);
  const type = sanitizeSignature(log.type || log.workout_type);
  const modeSignature = sanitizeSignature(log.workout_category || log.workout_type || log.type);

  if (!Number.isFinite(duration) || duration < WORKOUT_MIN_SECONDS) {
    return { xp: 0, reason: 'too_short', ratio: 0, durationBucket, modeSignature };
  }
  if (duration > MAX_DURATION_SECONDS) {
    return { xp: 0, reason: 'too_long', ratio: 0, durationBucket, modeSignature };
  }

  const completedMs = coerceMs(log.completedAt ?? log.createdAt ?? log.date);
  if (completedMs != null && completedMs > nowMs + 10 * 60 * 1000) {
    return { xp: 0, reason: 'future', ratio: 0, durationBucket, modeSignature };
  }

  // Runs have no planned target duration: award by minutes engaged,
  // halved for imported files (reduced trust per XP_MODEL_SPEC).
  if (type === 'run') {
    const distance = finitePositive(log.distance);
    if (distance <= 0) return { xp: 0, reason: 'no_distance', ratio: 0, durationBucket, modeSignature };
    let xp = Math.min(WORKOUT_XP_BASE, Math.floor(duration / 60));
    const source = String(log.source || '').trim().toLowerCase();
    if (source && source !== 'gps' && source !== 'live') xp = Math.floor(xp / 2);
    return { xp, reason: 'run', ratio: xp / WORKOUT_XP_BASE, durationBucket, modeSignature };
  }

  const targetSeconds = finitePositive(log.target_seconds);
  const plannedSets = Math.floor(finitePositive(log.planned_sets));
  const completedSets = Array.isArray(log.sets) ? log.sets.length : null;

  const durationRatio = targetSeconds > 0 ? clamp01(duration / targetSeconds) : null;
  const setsRatio =
    plannedSets > 0 && completedSets != null ? clamp01(completedSets / plannedSets) : null;

  if (durationRatio == null && setsRatio == null) {
    // Pre-1.4.0 logs carry no target: no basis to award, never guess.
    return { xp: 0, reason: 'no_target', ratio: 0, durationBucket, modeSignature };
  }

  const ratio =
    durationRatio != null && setsRatio != null
      ? Math.min(durationRatio, setsRatio)
      : (durationRatio ?? setsRatio);

  if (ratio < WORKOUT_MIN_RATIO) {
    return { xp: 0, reason: 'below_min_ratio', ratio, durationBucket, modeSignature };
  }
  return {
    xp: Math.round(WORKOUT_XP_BASE * ratio),
    reason: 'workout',
    ratio,
    durationBucket,
    modeSignature,
  };
}

// --- Incremental health XP -------------------------------------------------
// A health sync rewrites the whole day's totals, so awards are deltas
// against the tracker of already-awarded totals. Manual fields never
// advance the tracker (a later health value must still award in full).

function computeHealthDelta({ tracker = {}, log = {}, sleepGoalHours = 8 } = {}) {
  const sources = log?.sources || {};
  const sourceFor = (field) =>
    sources[field] ?? (field === 'steps' ? log?.steps_source : undefined);
  const isHealth = (field) => sourceFor(field) === HEALTH_CONNECT_SOURCE;

  const nextTracker = {
    stepsAwardedTo: finitePositive(tracker.stepsAwardedTo),
    distanceAwardedTo: finitePositive(tracker.distanceAwardedTo),
    caloriesAwardedTo: finitePositive(tracker.caloriesAwardedTo),
    sleepEvaluated: tracker.sleepEvaluated === true,
    xpBySection: { ...(tracker.xpBySection || {}) },
  };
  const events = [];

  const sections = [
    {
      section: 'steps',
      field: 'steps',
      trackerKey: 'stepsAwardedTo',
      total: (value) => stepsXpTotal(value),
      current: () => finitePositive(log?.steps),
    },
    {
      section: 'distance',
      field: 'distance_km',
      trackerKey: 'distanceAwardedTo',
      total: (value) => distanceXpTotal(value),
      current: () => finitePositive(log?.distance_km),
    },
    {
      section: 'calories',
      field: 'calories_burned',
      trackerKey: 'caloriesAwardedTo',
      total: (value) => caloriesXpTotal(value),
      current: () => finitePositive(log?.calories_burned),
    },
  ];

  for (const { section, field, trackerKey, total, current } of sections) {
    if (!isHealth(field)) continue;
    const value = current();
    const sectionTotal = total(value);
    const previous = finitePositive(nextTracker.xpBySection[section]);
    const delta = sectionTotal - previous;
    if (delta > 0) {
      // Event IDs carry XP points only, never raw health values
      // (XP_MODEL_SPEC: ledger keeps aggregates, not readings).
      events.push({ section, xp: delta, awardedTo: value, eventId: `health:${section}:xp${sectionTotal}` });
    }
    nextTracker.xpBySection[section] = sectionTotal;
    if (value > nextTracker[trackerKey]) nextTracker[trackerKey] = value;
  }

  if (!nextTracker.sleepEvaluated && isHealth('sleep_duration_hours')) {
    const xp = sleepXpTotal(log?.sleep_duration_hours, sleepGoalHours);
    if (xp > 0) {
      events.push({
        section: 'sleep',
        xp,
        awardedTo: finitePositive(log?.sleep_duration_hours),
        eventId: 'health:sleep:goal',
      });
    }
    nextTracker.xpBySection.sleep = xp;
    nextTracker.sleepEvaluated = true;
  }

  const rewardCap = HEALTH_DAILY_CAP;
  let remaining = rewardCap;
  const cappedEvents = [];
  for (const event of events) {
    if (remaining <= 0) break;
    const xp = Math.min(event.xp, remaining);
    if (xp > 0) cappedEvents.push({ ...event, xp });
    remaining -= xp;
  }

  return { events: cappedEvents, tracker: nextTracker };
}

// --- Levels, streaks, weeks ------------------------------------------------

function levelForXp(xpTotal) {
  return 1 + Math.floor(Math.sqrt(Math.max(0, finitePositive(xpTotal)) / 100));
}

/** Monday (local) dateKey for a yyyy-mm-dd local dateKey. */
function weekKeyForDateKey(dateKey) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateKey || ''));
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (Number.isNaN(date.getTime())) return null;
  const day = date.getDay(); // 0=Sunday
  const diffToMonday = (day + 6) % 7;
  date.setDate(date.getDate() - diffToMonday);
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function previousDateKey(dateKey) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateKey || ''));
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  date.setDate(date.getDate() - 1);
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function nextStreakDays({ streakDays = 0, lastXpDate = null } = {}, dateKey) {
  if (!dateKey) return Math.max(0, Math.floor(finitePositive(streakDays)));
  if (lastXpDate === dateKey) return Math.max(1, Math.floor(finitePositive(streakDays)) || 1);
  if (lastXpDate === previousDateKey(dateKey)) {
    return Math.max(1, Math.floor(finitePositive(streakDays))) + 1;
  }
  return 1;
}

function applyWeeklyXp({ weekKey = null, weekXp = 0 } = {}, xp, dateKey) {
  const thisWeek = weekKeyForDateKey(dateKey);
  if (!thisWeek) return { weekKey: null, weekXp: finitePositive(weekXp) };
  if (weekKey === thisWeek) return { weekKey, weekXp: finitePositive(weekXp) + finitePositive(xp) };
  return { weekKey: thisWeek, weekXp: finitePositive(xp) };
}

function leagueForWeeklyXp(weeklyXp) {
  const xp = finitePositive(weeklyXp);
  if (xp >= 300) return 'Diamond';
  if (xp >= 150) return 'Platinum';
  if (xp >= 75) return 'Gold';
  if (xp >= 25) return 'Silver';
  return 'Bronze';
}

export {
  HEALTH_CONNECT_SOURCE,
  XP_SECTION_CAPS,
  HEALTH_DAILY_CAP,
  DAILY_CAP,
  WORKOUT_XP_BASE,
  stepsXpTotal,
  distanceXpTotal,
  caloriesXpTotal,
  sleepXpTotal,
  computeWorkoutXp,
  computeHealthDelta,
  levelForXp,
  weekKeyForDateKey,
  previousDateKey,
  nextStreakDays,
  applyWeeklyXp,
  leagueForWeeklyXp,
};
