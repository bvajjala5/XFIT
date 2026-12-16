import test from 'node:test'
import assert from 'node:assert/strict'
import {
  addDaysKey,
  buildInsightsCsv,
  consistencyAndSpacing,
  correlationPatterns,
  dailyVolumeByDate,
  readinessAfterVolume,
  recoveryWindow,
  workloadRatio,
} from './advancedInsightsCalc.js'

const NOW = new Date('2026-12-15T12:00:00')

function logOn(dateKey, { reps = 0, minutes = 60, type = 'strength' } = {}) {
  return {
    workout_type: type,
    completedAt: new Date(`${dateKey}T10:00:00`),
    duration_seconds: minutes * 60,
    sets: reps ? [{ exercise: 'Squat', mode: 'reps', reps: String(reps), weight: 0 }] : [],
  }
}
function checkinOn(dateKey, readiness, extra = {}) {
  return { id: dateKey, date: dateKey, readiness, ...extra }
}

test('dailyVolumeByDate aggregates reps and minutes per local day', () => {
  const byDate = dailyVolumeByDate([logOn('2026-12-10', { reps: 40, minutes: 30 }), logOn('2026-12-10', { reps: 10, minutes: 15 })])
  assert.equal(byDate.get('2026-12-10').reps, 50)
  assert.equal(byDate.get('2026-12-10').minutes, 45)
  assert.equal(byDate.get('2026-12-10').workouts, 2)
})

test('readinessAfterVolume compares next-day readiness after heavy vs moderate days', () => {
  const checkins = []
  const logs = []
  // 10 workout days: odd days heavy (300 reps), even days moderate (100 reps).
  // Next-day readiness: 55 after heavy, 80 after moderate.
  for (let i = 0; i < 10; i += 1) {
    const day = addDaysKey('2026-12-01', i * 2)
    const heavy = i % 2 === 0
    logs.push(logOn(day, { reps: heavy ? 300 : 100 }))
    checkins.push(checkinOn(addDaysKey(day, 1), heavy ? 55 : 80))
  }
  const result = readinessAfterVolume(checkins, logs)
  assert.ok(result)
  assert.equal(result.highAvg, 55)
  assert.equal(result.moderateAvg, 80)
  assert.equal(result.diff, 25)
  assert.equal(result.pct, 31)
})

test('workloadRatio flags the optimal zone and overreaching', () => {
  const logs = []
  // Chronic baseline: 120 min/week for the 3 weeks before the acute week.
  for (const offset of [8, 15, 22]) logs.push(logOn(addDaysKey('2026-12-15', -offset), { minutes: 120 }))
  // Acute week: 150 minutes -> ratio 150/120 = 1.25 (optimal).
  logs.push(logOn('2026-12-13', { minutes: 150 }))
  const optimal = workloadRatio(logs, NOW)
  assert.equal(optimal.zone, 'optimal')
  assert.equal(optimal.ratio, 1.25)

  const heavy = workloadRatio([...logs, logOn('2026-12-14', { minutes: 90 })], NOW)
  assert.equal(heavy.zone, 'overreaching')
  assert.ok(heavy.ratio > 1.5)

  const fresh = workloadRatio([logOn('2026-12-14', { minutes: 60 })], NOW)
  assert.equal(fresh.ratio, null)
  assert.equal(fresh.zone, 'insufficient')
})

test('recoveryWindow detects a low-readiness streak and a peak day', () => {
  const logs = [logOn('2026-12-12', {})]
  const lowStreak = [
    checkinOn('2026-12-12', 82),
    checkinOn('2026-12-13', 55),
    checkinOn('2026-12-14', 48),
    checkinOn('2026-12-15', 52),
  ]
  const deload = recoveryWindow(lowStreak, logs, NOW)
  assert.equal(deload.status, 'deload')
  assert.equal(deload.lowStreak, 3)

  const peak = recoveryWindow([checkinOn('2026-12-15', 91)], logs, NOW)
  assert.equal(peak.status, 'peak')
})

test('consistencyAndSpacing scores active days and the 48h spacing effect', () => {
  const checkins = []
  const logs = []
  // Strength every 3 days (spaced) with readiness 80, then a back-to-back
  // pair with readiness 65.
  const strengthDays = ['2026-11-20', '2026-11-23', '2026-11-26', '2026-11-29', '2026-12-10', '2026-12-11']
  for (const day of strengthDays) {
    logs.push(logOn(day, { type: 'strength' }))
    checkins.push(checkinOn(day, day === '2026-12-11' ? 65 : 80))
  }
  const result = consistencyAndSpacing(checkins, logs, NOW)
  assert.ok(result.score > 0 && result.score <= 100)
  // Only one close-spaced sample -> no spacing claim yet.
  assert.equal(result.spacing, null)
})

test('correlationPatterns only reports meaningful signals', () => {
  const checkins = []
  for (let i = 0; i < 12; i += 1) {
    const day = addDaysKey('2026-12-01', i)
    // Readiness rises steadily with sleep hours.
    checkins.push(checkinOn(day, 40 + i * 4, { sleepHours: 5 + i * 0.3, energy: 3 }))
  }
  const patterns = correlationPatterns(checkins)
  assert.ok(patterns.length >= 1)
  assert.equal(patterns[0].label, 'sleep')
  assert.ok(Math.abs(patterns[0].r) > 0.9)
})


test('buildInsightsCsv includes check-in and workout sections', () => {
  const csv = buildInsightsCsv(
    [checkinOn('2026-12-14', 80, { sleepHours: 7.5, energy: 4 })],
    [logOn('2026-12-13', { reps: 30, minutes: 45 })],
    NOW,
  )
  assert.ok(csv.includes('Daily check-ins (last 90 days)'))
  assert.ok(csv.includes('2026-12-14,80,7.5,4'))
  assert.ok(csv.includes('Workouts (last 90 days)'))
  assert.ok(csv.includes('2026-12-13'))
  assert.ok(csv.includes(',45,'))
})
