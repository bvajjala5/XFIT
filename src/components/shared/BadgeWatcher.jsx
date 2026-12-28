import { useEffect } from 'react'
import { useAuth } from '@/lib/AuthContext'
import useWorkoutLogs from '@/hooks/useWorkoutLogs'
import { calcStreak } from '@/lib/utils'
import { findNewBadges } from '@/lib/badges'
import { celebrateBadge } from '@/lib/celebrations'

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
    fresh.forEach((badge) => celebrateBadge(badge))
  }, [uid, isSuccess, logs])

  return null
}
