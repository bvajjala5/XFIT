import { BADGE_DEFS, badgeProgress, evaluateUnlockedBadges, readUnlockedBadges } from './badges.js'
import { logDay, streakStats, startOfLocalWeek, localDateStr } from './utils.js'

export function nextBadge(logs, uid, stats = streakStats(logs)) {
  const earned = readUnlockedBadges(uid)
  evaluateUnlockedBadges({ logs, streak: stats.best }).forEach(b => earned.add(b.id))
  return BADGE_DEFS.filter(b => !earned.has(b.id)).map(b => {
    const progress = badgeProgress(b.id, logs.length, stats.current)
    return { ...b, ...progress, remaining: progress ? progress.target - progress.current : Infinity }
  }).sort((a,b) => a.remaining - b.remaining)[0]
}

export function sessionReward(logs, id, uid) {
  const updated = [...logs.filter(log => log.id !== id), { completedAt: new Date() }]
  const stats = streakStats(updated)
  const next = nextBadge(updated, uid, stats)
  return [stats.current > 1 ? `${stats.current}-day streak` : 'Active today',
    next?.target ? `${next.current}/${next.target} toward ${next.label}` : 'Session saved'].join(' · ')
}

export function weekProgress(logs, now = new Date()) {
  const start = startOfLocalWeek(now)
  const sunday = logDay({ completedAt: start })
  const today = logDay({ completedAt: now })
  const dates = Array.from({ length: today - sunday + 1 }, (_, i) => {
    const day = new Date(start)
    day.setDate(day.getDate() + i)
    return localDateStr(day)
  })
  const week = logs.filter(log => {
    const day = logDay(log)
    return day != null && day >= sunday && day <= today
  })
  const meters = week.reduce((sum, log) => sum + (log.type === 'run' || log.workout_type === 'run' ? Math.max(0, Number(log.distance) || 0) : 0), 0)
  const days = new Set(week.map(logDay)).size
  const rotating = [
    { id: 'days', label: 'Be active on 2 days', value: days, target: 2 },
    { id: 'minutes', label: 'Move for 45 minutes', value: Math.floor(week.reduce((sum,l) => sum + l.duration_seconds, 0)/60), target: 45 },
    { id: 'checkins', label: 'Check in on 3 days', target: 3 },
  ]
  return { dates, quests: [
    { id: 'workouts', label: 'Complete 3 sessions', value: week.length, target: 3 },
    { id: 'meals', label: 'Log 5 meals', target: 5 },
    { id: 'run', label: 'Run 5 km total', value: meters, target: 5000 },
    rotating[Math.floor(sunday / 7) % rotating.length],
  ] }
}
