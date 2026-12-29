import { collection, doc, getDoc, getDocs, limit, query, where } from 'firebase/firestore/lite'
import { useQuery } from '@tanstack/react-query'
import { db } from '@/lib/firestore'
import { localDateStr } from '@/lib/utils'

export default function useDailyProgress(uid) {
  const todayStr = localDateStr()
  // Daily inputs live in other collections/keys. Aggregate them locally into
  // buckets for the goal rules; none of these values are sent to Uttar AI.
  return useQuery({
    queryKey: ['goal-context', uid, todayStr],
    queryFn: async () => {
      const [checkinSnap, healthSnap, mealSnap, scheduleSnap, aiWorkoutSnap, pastCheckins, mealDays] = await Promise.all([
        getDoc(doc(db, 'users', uid, 'checkins', todayStr)),
        getDoc(doc(db, 'users', uid, 'healthLogs', todayStr)),
        getDocs(query(collection(db, 'users', uid, 'foodLogs', todayStr, 'entries'), limit(1))),
        getDocs(query(collection(db, 'users', uid, 'schedule'), limit(8))).catch(() => null),
        getDocs(query(collection(db, 'users', uid, 'customWorkouts'), where('source', '==', 'uttar_ai'), limit(1))).catch(() => null),
        getDocs(query(collection(db, 'users', uid, 'checkins'), limit(1))).catch(() => null),
        getDocs(query(collection(db, 'users', uid, 'foodLogs'), limit(1))).catch(() => null),
      ])
      const checkin = checkinSnap.exists() ? checkinSnap.data() : {}
      const health = healthSnap.exists() ? healthSnap.data() : {}
      // Skip/dismiss also stamp xfit_checkin_date. Only saved documents count.
      const checkinToday = checkinSnap.exists()
      const hasCheckin = checkinToday || !!pastCheckins?.size
      const sleepHours = checkin.sleepHours != null ? Number(checkin.sleepHours) : Number(health.sleep_duration_hours)
      const mealLogged = !!mealSnap?.size
      const hasMeal = mealLogged || !!mealDays?.size
      const hasSplit = !!(scheduleSnap && scheduleSnap.docs.some((d) => {
        const data = d.data() || {}
        return !data.is_rest_day && data.workout_id !== 'locked-in' && !!(data.workout_id || data.workout_title)
      }))
      const hasAIWorkout = !!(aiWorkoutSnap && !aiWorkoutSnap.empty)
      return {
        checkinToday,
        hasCheckin,
        steps: Number(health.steps) || 0,
        water: Number(checkin.hydrationGlasses) || 0,
        sleepHours: Number.isFinite(sleepHours) ? sleepHours : 0,
        nutritionOnTrack: checkin.nutritionOnTrack === 'yes',
        mealLogged,
        hasMeal,
        hasSplit,
        hasAIWorkout,
      }
    },
    enabled: !!uid,
    staleTime: 60_000,
  })
}
