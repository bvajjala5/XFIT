import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { collection, getDocs, orderBy, query } from 'firebase/firestore/lite';
import { db } from '@/lib/firestore';
import { useAuth } from '@/lib/AuthContext';
import { getPendingWorkoutLogs, WORKOUT_LOGS_CHANGED } from '@/lib/workoutLogQueue';
import { isValidCompletedWorkout, normalizeWorkoutLog, sortWorkoutLogs } from '@/lib/workoutLogs';

const QUERY_KEY = 'workout-logs';

/**
 * The single source of completed workout logs for Home, History, Stats,
 * Profile and grounded AI snippets. Remote and queued offline logs are merged
 * and short fragments are excluded everywhere.
 */
export default function useWorkoutLogs() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const uid = user?.uid;

  useEffect(() => {
    if (!uid) return undefined;
    const refresh = () => queryClient.invalidateQueries({ queryKey: [QUERY_KEY, uid] });
    window.addEventListener(WORKOUT_LOGS_CHANGED, refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener(WORKOUT_LOGS_CHANGED, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, [queryClient, uid]);

  const result = useQuery({
    queryKey: [QUERY_KEY, uid],
    queryFn: async () => {
      if (!uid) return [];
      const snap = await getDocs(query(
        collection(db, 'users', uid, 'workouts'),
        orderBy('completedAt', 'desc'),
      ));
      const remote = snap.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
      const pending = getPendingWorkoutLogs(uid).map((entry) => ({
        id: entry.id,
        ...entry.log,
        pending: true,
      }));
      const seen = new Set(remote.map((log) => log.id));
      return sortWorkoutLogs(
        [...pending.filter((log) => !seen.has(log.id)), ...remote]
          .map(normalizeWorkoutLog)
          .filter(isValidCompletedWorkout),
      );
    },
    enabled: Boolean(uid),
    staleTime: 1000 * 30,
  });

  return { ...result, logs: result.data ?? [] };
}
