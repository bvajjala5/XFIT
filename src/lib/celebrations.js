import { formatRecord } from './recordComparison.js'

// Tiny event bus for celebratory achievements (badges, PRs, goal ticks,
// milestones). A single host mounted at the app root renders the queue.

export const CELEBRATE_EVENT = 'xfit:celebrate'
export const CELEBRATION_CHANGE_EVENT = 'xfit:celebration-change'

let celebrationSequence = 0

export function celebrate(detail = {}) {
  if (typeof window === 'undefined' || !detail || !detail.title) return null
  const payload = {
    id: `cel-${Date.now()}-${++celebrationSequence}`,
    kind: 'achievement',
    ...detail,
  }
  window.dispatchEvent(new CustomEvent(CELEBRATE_EVENT, { detail: payload }))
  return payload
}

export function celebrateBadge(badge) {
  if (!badge) return null
  return celebrate({
    kind: 'badge',
    title: 'Badge unlocked!',
    subtitle: badge.label,
    description: badge.desc,
    icon: badge.icon,
    badgeId: badge.id,
  })
}

export function celebrateGoal(text, progress) {
  return celebrate({
    kind: 'goal',
    title: 'Goal complete!',
    subtitle: String(text || 'Goal ticked off'),
    description: progress ? `${progress.done} of ${progress.total} goals complete` : 'Goal saved.',
    icon: 'Target',
  })
}

export function celebratePR({ exercise, value, unit, notes } = {}) {
  if (!exercise) return null
  const amount = value == null ? '' : ` · ${unit ? formatRecord(exercise, { value, unit }) : value}`
  return celebrate({
    kind: 'pr',
    title: 'New Personal Record!',
    subtitle: `${exercise}${amount}`,
    description: notes ? String(notes) : 'A new best — keep that momentum going.',
    icon: 'Trophy',
  })
}

export function celebrateMilestone({ title, subtitle, description, icon = 'Trophy', kind = 'milestone', logId } = {}) {
  return celebrate({ kind, title, subtitle, description, icon, logId })
}
