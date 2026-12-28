import { useEffect } from 'react'
import { useAuth } from '@/lib/AuthContext'
import useWorkoutLogs from '@/hooks/useWorkoutLogs'
import { calcStreak } from '@/lib/utils'
import { findNewBadges } from '@/lib/badges'
import { celebrateBadge, celebrateMilestone } from '@/lib/celebrations'

/**
 * App-wide badge evaluator. Runs after workout logs settle so any badge earned
 * during a workout or run is queued for the celebratory overlay once the
 * activity finishes, instead of being discovered only on the Stats page.
 */
export default function BadgeWatcher() {
  const { user } = useAuth()
  const { logs, isSuccess } = useWorkoutLogs()
  const uid = user?.uid

  useEffect(() => {
    if (!uid || !isSuccess) return
    const fresh = findNewBadges({ uid, logs, streak: calcStreak(logs) })
    if (fresh.length === 1) celebrateBadge(fresh[0])
    if (fresh.length > 1) celebrateMilestone({
      kind: 'badge',
      title: `${fresh.length} badges unlocked`,
      subtitle: fresh.slice(0, 2).map(b => b.label).join(' · '),
      description: 'See all your badges in Insights → Stats.',
    })
  }, [uid, isSuccess, logs])

  return null
}
