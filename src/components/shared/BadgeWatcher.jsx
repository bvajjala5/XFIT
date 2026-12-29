import { useEffect, useRef } from 'react'
import { useAuth } from '@/lib/AuthContext'
import useWorkoutLogs from '@/hooks/useWorkoutLogs'
import { streakStats } from '@/lib/utils'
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
  const loaded = useRef(null)

  useEffect(() => {
    if (!uid || !isSuccess) return
    const fresh = findNewBadges({ uid, logs, streak: streakStats(logs).best })
    // On sign-in hydrate historical unlocks silently, including on a new device.
    if (loaded.current !== uid) {
      loaded.current = uid
      return
    }
    if (fresh.length === 1) celebrateBadge(fresh[0])
    if (fresh.length > 1) celebrateMilestone({
      kind: 'badge',
      title: `${fresh.length} badges unlocked`,
      subtitle: fresh.slice(0, 2).map(b => b.label).join(' · '),
      description: 'Revisit your badges in Achievements.',
    })
  }, [uid, isSuccess, logs])

  return null
}
