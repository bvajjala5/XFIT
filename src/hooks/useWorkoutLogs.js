import { useEffect, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { collection, getDocs } from 'firebase/firestore/lite';
import { db } from '@/lib/firestore';
import { useAuth } from '@/lib/AuthContext';
import { getPendingWorkoutLogs, WORKOUT_LOGS_CHANGED } from '@/lib/workoutLogQueue';
import { isValidCompletedWorkout, normalizeWorkoutLog, sortWorkoutLogs } from '@/lib/workoutLogs';

const QUERY_KEY = 'workout-logs';

/**
 * The single source of completed workout logs for Home, History, Stats,
 * Profile and grounded AI snippets. Remote and queued offline logs are merged
 * and short fragments are excluded everywhere. If the remote read fails, the
 * last cached remote logs and this device's queued logs stay visible.
 */
export default function useWorkoutLogs() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const uid = user?.uid;
  const queryKey = useMemo(() => [QUERY_KEY, uid], [uid]);

  useEffect(() => {
    if (!uid) return undefined;
    const refresh = () => queryClient.invalidateQueries({ queryKey });
    window.addEventListener(WORKOUT_LOGS_CHANGED, refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener(WORKOUT_LOGS_CHANGED, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, [queryClient, queryKey, uid]);

  const result = useQuery({
    queryKey,
    queryFn: async () => {
      if (!uid) return { logs: [], remote: [], readError: false };

      let remote = queryClient.getQueryData(queryKey)?.remote ?? [];
      let readError = false;
      try {
        // No orderBy: legacy docs without completedAt must still be readable.
        const snap = await getDocs(collection(db, 'users', uid, 'workouts'));
        remote = snap.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
      } catch (error) {
        console.warn('Could not refresh workout logs; showing saved sessions.', error);
        readError = true;
      }

      const pending = getPendingWorkoutLogs(uid).map((entry) => ({
        id: entry.id,
        ...entry.log,
        pending: true,
      }));
      const seen = new Set(remote.map((log) => log.id));
      const merged = [...pending.filter((log) => !seen.has(log.id)), ...remote]
        .map(normalizeWorkoutLog)
        .filter(isValidCompletedWorkout);

      return { logs: sortWorkoutLogs(merged), remote, readError };
    },
    enabled: Boolean(uid),
    staleTime: 1000 * 30,
  });

  const readError = Boolean(result.data?.readError);
  return {
    ...result,
    logs: result.data?.logs ?? [],
    readError,
    isError: result.isError || readError,
  };
}
