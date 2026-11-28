import { useQuery } from '@tanstack/react-query';
import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore/lite';
import { db } from '@/lib/firestore';
import { useAuth } from '@/lib/AuthContext';

/** Shared recent workout logs for Home, Stats, and grounded AI snippets. */
export default function useWorkoutLogs() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['workout-logs', user?.uid],
    queryFn: async () => {
      if (!user) return [];
      const snap = await getDocs(query(
        collection(db, 'users', user.uid, 'workouts'),
        orderBy('completedAt', 'desc'),
        limit(100),
      ));
      return snap.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
    },
    enabled: Boolean(user),
    staleTime: 1000 * 60 * 5,
  });
}
