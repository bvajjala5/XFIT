// Pure calculations for Advanced Insights (Stats tab, Pro-gated).
// Kept separate from the component so every formula is unit-testable and
// the numbers shown to users are reproducible from their own logs/check-ins.

const DAY_MS = 24 * 60 * 60 * 1000;

export function toDate(value) {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value.toDate === 'function') {
    try { return toDate(value.toDate()); } catch { return null; }
  }
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function dayKeyOf(date) {
  const d = toDate(date);
  if (!d) return null;
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function addDaysKey(key, delta) {
  const [y, m, d] = String(key).split('-').map(Number);
  const date = new Date(y, (m || 1) - 1, d || 1);
  date.setDate(date.getDate() + delta);
  return dayKeyOf(date);
}

export function leadingInt(value) {
  const match = String(value ?? '').match(/\d+(\.\d+)?/);
  return match ? Number(match[0]) : 0;
}

export function logDateOf(log) {
  return toDate(log?.completedDate || log?.completedAt || log?.createdAt || log?.date);
}

export function logMinutes(log) {
  const seconds = Number(log?.duration_seconds ?? log?.duration) || 0;
  return Math.max(0, seconds) / 60;
}

export function logReps(log) {
  if (!Array.isArray(log?.sets)) return 0;
  return log.sets.reduce((sum, set) => sum + leadingInt(set?.reps), 0);
}

/** Map of local date key -> { reps, minutes, workouts } for every logged day. */
export function dailyVolumeByDate(logs = []) {
  const byDate = new Map();
  for (const log of logs || []) {
    const key = dayKeyOf(logDateOf(log));
    if (!key) continue;
    const cur = byDate.get(key) || { reps: 0, minutes: 0, workouts: 0 };
    cur.reps += logReps(log);
    cur.minutes += logMinutes(log);
    cur.workouts += 1;
    byDate.set(key, cur);
  }
  return byDate;
}

export function pearson(pairs) {
  const n = pairs.length;
  if (n < 8) return null;
  const meanX = pairs.reduce((s, p) => s + p[0], 0) / n;
  const meanY = pairs.reduce((s, p) => s + p[1], 0) / n;
  let num = 0;
  let denX = 0;
  let denY = 0;
  for (const [x, y] of pairs) {
    num += (x - meanX) * (y - meanY);
    denX += (x - meanX) ** 2;
    denY += (y - meanY) ** 2;
  }
  if (!denX || !denY) return null;
  return { r: num / Math.sqrt(denX * denY), n };
}

/** Readiness vs sleep / morning-energy patterns; only meaningful signals pass. */
export function correlationPatterns(checkins = []) {
  const out = [];
  const usable = (checkins || []).filter((c) => Number.isFinite(Number(c.readiness)));
  const sleep = pearson(usable
    .filter((c) => Number.isFinite(Number(c.sleepHours)))
    .map((c) => [Number(c.readiness), Number(c.sleepHours)]));
  if (sleep && Math.abs(sleep.r) >= 0.25) out.push({ label: 'sleep', ...sleep });
  const energy = pearson(usable
    .filter((c) => Number.isFinite(Number(c.energy)))
    .map((c) => [Number(c.readiness), Number(c.energy)]));
  if (energy && Math.abs(energy.r) >= 0.25) out.push({ label: 'morning energy rating', ...energy });
  return out.sort((a, b) => Math.abs(b.r) - Math.abs(a.r));
}

/**
 * Readiness on the day AFTER a workout, split by that session's volume.
 * High-volume days are the top half by reps (median split). Returns null
 * until there are at least 8 paired days with both sides represented.
 */
export function readinessAfterVolume(checkins = [], logs = []) {
  const readinessByDate = new Map();
  for (const c of checkins || []) {
    const key = c.date || c.id;
    if (key && Number.isFinite(Number(c.readiness))) readinessByDate.set(key, Number(c.readiness));
  }
  const volume = dailyVolumeByDate(logs);
  const pairs = [];
  for (const [dateKey, vol] of volume) {
    const next = readinessByDate.get(addDaysKey(dateKey, 1));
    if (next != null) pairs.push({ reps: vol.reps, nextReadiness: next });
  }
  if (pairs.length < 8) return null;
  // Rank-based split (top half vs bottom half by reps) so tied volumes at
  // the median still form two meaningful groups.
  const byReps = [...pairs].sort((a, b) => a.reps - b.reps);
  const mid = Math.floor(byReps.length / 2);
  const moderate = byReps.slice(0, mid);
  const high = byReps.slice(mid);
  const median = high[0].reps;
  if (high.length < 3 || moderate.length < 3) return null;
  const avg = (arr) => arr.reduce((s, p) => s + p.nextReadiness, 0) / arr.length;
  const highAvg = avg(high);
  const moderateAvg = avg(moderate);
  const diff = moderateAvg - highAvg;
  return {
    highAvg: Math.round(highAvg),
    moderateAvg: Math.round(moderateAvg),
    diff: Math.round(diff),
    pct: moderateAvg ? Math.round((diff / moderateAvg) * 100) : 0,
    thresholdReps: median,
    highN: high.length,
    moderateN: moderate.length,
  };
}

/**
 * Acute:chronic workload ratio. Acute = minutes in the last 7 days.
 * Chronic = average weekly minutes across the 3 full weeks before that
 * (days -28..-8). Zones: <0.8 building back, 0.8–1.3 optimal,
 * 1.3–1.5 caution, >1.5 overreaching. Null ratio until there is a baseline.
 */
export function workloadRatio(logs = [], now = new Date()) {
  const nowMs = now.getTime();
  const volume = dailyVolumeByDate(logs);
  let acute = 0;
  let chronicTotal = 0;
  for (let offset = 0; offset < 28; offset += 1) {
    const key = dayKeyOf(new Date(nowMs - offset * DAY_MS));
    const minutes = volume.get(key)?.minutes || 0;
    if (offset < 7) acute += minutes;
    else chronicTotal += minutes;
  }
  const chronicWeekly = chronicTotal / 3;
  if (chronicWeekly <= 0) {
    return { ratio: null, acute: Math.round(acute), chronicWeekly: 0, zone: 'insufficient' };
  }
  const ratio = acute / chronicWeekly;
  const zone = ratio > 1.5 ? 'overreaching' : ratio > 1.3 ? 'caution' : ratio >= 0.8 ? 'optimal' : 'building';
  return { ratio: Math.round(ratio * 100) / 100, acute: Math.round(acute), chronicWeekly: Math.round(chronicWeekly), zone };
}

/**
 * Recovery window from the latest readiness trend.
 * - peak: latest check-in >= 75
 * - recover/deload: 2+ consecutive low (<60) check-ins at the tail
 * - steady: latest 50–74
 * - easy: latest < 50 (single low day)
 * Also estimates the readiness gain observed after rest days (previous day
 * had no workout) vs after workout days, over the last 21 days.
 */
export function recoveryWindow(checkins = [], logs = [], now = new Date()) {
  const sorted = (checkins || [])
    .filter((c) => Number.isFinite(Number(c.readiness)))
    .map((c) => ({ date: c.date || c.id, value: Math.round(Number(c.readiness)) }))
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));
  if (!sorted.length) {
    return { status: 'unknown', headline: 'Check in to see your window', detail: 'A few daily check-ins unlock a personalised training recommendation.', lowStreak: 0, gainPct: null };
  }
  let lowStreak = 0;
  for (let i = sorted.length - 1; i >= 0; i -= 1) {
    if (sorted[i].value < 60) lowStreak += 1;
    else break;
  }
  const volume = dailyVolumeByDate(logs);
  const afterRest = [];
  const afterWorkout = [];
  for (const entry of sorted) {
    const prevKey = addDaysKey(entry.date, -1);
    const prevVolume = volume.get(prevKey);
    if (!prevVolume) continue;
    // Only the last 3 weeks of check-ins inform the gain estimate.
    const entryTime = new Date(`${entry.date}T12:00:00`).getTime();
    if (now.getTime() - entryTime > 21 * DAY_MS) continue;
    (prevVolume.workouts > 0 ? afterWorkout : afterRest).push(entry.value);
  }
  let gainPct = null;
  if (afterRest.length >= 3 && afterWorkout.length >= 3) {
    const avg = (arr) => arr.reduce((s, v) => s + v, 0) / arr.length;
    const base = avg(afterWorkout);
    if (base > 0) gainPct = Math.round(((avg(afterRest) - base) / base) * 100);
  }

  const latest = sorted[sorted.length - 1].value;
  if (latest < 60 && lowStreak >= 2) {
    return {
      status: 'deload',
      headline: 'Deload recommended',
      detail: `${lowStreak} low-readiness check-ins in a row — take 1–2 lighter days (mobility, easy cardio) before pushing hard again.`,
      lowStreak,
      gainPct,
    };
  }
  if (latest >= 75) {
    return {
      status: 'peak',
      headline: 'Peak window — train hard today',
      detail: gainPct != null && gainPct > 0
        ? `Readiness trends up after rest days in your data (+${gainPct}%). Cleared for high-intensity training today.`
        : 'Latest readiness is in the green — a good day for your hardest session.',
      lowStreak,
      gainPct,
    };
  }
  if (latest < 50) {
    return {
      status: 'easy',
      headline: 'Easy day today',
      detail: 'Today’s readiness is low — keep intensity light and prioritize sleep tonight.',
      lowStreak,
      gainPct,
    };
  }
  return {
    status: 'steady',
    headline: 'Good to train — moderate intensity',
    detail: gainPct != null && gainPct > 0
      ? `Readiness tends to rebound after rest days in your data (+${gainPct}%). Moderate work today, hard work tomorrow.`
      : 'Readiness is mid-range — solid training day at moderate intensity.',
    lowStreak,
    gainPct,
  };
}

/**
 * Consistency score = share of the last 28 days with a check-in or workout.
 * Spacing effect = average readiness on strength-session days spaced 48h+
 * from the previous strength session vs closer together.
 */
export function consistencyAndSpacing(checkins = [], logs = [], now = new Date()) {
  const activeDays = new Set();
  for (let offset = 0; offset < 28; offset += 1) {
    activeDays.add(dayKeyOf(new Date(now.getTime() - offset * DAY_MS)));
  }
  const checkinKeys = new Set((checkins || []).map((c) => c.date || c.id).filter(Boolean));
  const workoutDays = new Set(dailyVolumeByDate(logs).keys());
  let activeCount = 0;
  for (const key of activeDays) {
    if (checkinKeys.has(key) || workoutDays.has(key)) activeCount += 1;
  }
  const score = Math.round((activeCount / 28) * 100);

  const readinessByDate = new Map();
  for (const c of checkins || []) {
    const key = c.date || c.id;
    if (key && Number.isFinite(Number(c.readiness))) readinessByDate.set(key, Number(c.readiness));
  }
  const isStrength = (log) => /strength/i.test(String(log?.workout_type || log?.workoutType || log?.type || log?.category || ''));
  const strengthDays = [...new Set((logs || []).filter(isStrength).map((log) => dayKeyOf(logDateOf(log))).filter(Boolean))]
    .sort();
  const spaced = [];
  const close = [];
  for (let i = 1; i < strengthDays.length; i += 1) {
    const prev = new Date(`${strengthDays[i - 1]}T12:00:00`).getTime();
    const cur = new Date(`${strengthDays[i]}T12:00:00`).getTime();
    const gapDays = Math.round((cur - prev) / DAY_MS);
    const readiness = readinessByDate.get(strengthDays[i]);
    if (readiness == null) continue;
    (gapDays >= 2 ? spaced : close).push(readiness);
  }
  let spacing = null;
  if (spaced.length >= 3 && close.length >= 3) {
    const avg = (arr) => arr.reduce((s, v) => s + v, 0) / arr.length;
    spacing = {
      spacedAvg: Math.round(avg(spaced)),
      closeAvg: Math.round(avg(close)),
      diff: Math.round(avg(spaced) - avg(close)),
    };
  }
  return { score, activeDays: activeCount, spacing };
}


function csvCell(value) {
  const text = String(value ?? '');
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** CSV report (check-ins + workouts, last 90 days) for Profile > Advanced. */
export function buildInsightsCsv(checkins = [], logs = [], now = new Date()) {
  const rows = [['Uttar Fitness advanced insights report']];
  rows.push([]);
  rows.push(['Daily check-ins (last 90 days)']);
  rows.push(['Date', 'Readiness', 'Sleep (h)', 'Energy', 'Soreness', 'Stress'].map(csvCell).join(','));
  const sorted = [...checkins].sort((a, b) => String(a.date || a.id).localeCompare(String(b.date || b.id)));
  for (const c of sorted) {
    rows.push([c.date || c.id, c.readiness ?? '', c.sleepHours ?? '', c.energy ?? '', c.soreness ?? '', c.stress ?? ''].map(csvCell).join(','));
  }
  rows.push([]);
  rows.push(['Workouts (last 90 days)']);
  rows.push(['Date', 'Workout', 'Minutes', 'Sets', 'Reps'].map(csvCell).join(','));
  const cutoff = now.getTime() - 90 * DAY_MS;
  const sortedLogs = [...logs].sort((a, b) => (logDateOf(a)?.getTime() || 0) - (logDateOf(b)?.getTime() || 0));
  for (const log of sortedLogs) {
    const when = logDateOf(log);
    if (!when || when.getTime() < cutoff) continue;
    rows.push([
      dayKeyOf(when),
      log?.workout_title || log?.title || '',
      Math.round(logMinutes(log)),
      Array.isArray(log?.sets) ? log.sets.length : 0,
      logReps(log),
    ].map(csvCell).join(','));
  }
  return rows.map((r) => (Array.isArray(r) ? r.join('\n') : r)).join('\n');
}
