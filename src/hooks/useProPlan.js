import { useQuery } from '@tanstack/react-query';
import { collection, doc, getDoc, getDocs } from 'firebase/firestore/lite';
import { db } from '@/lib/firestore';
import { useAuth } from '@/lib/AuthContext';
import { planSummary } from '@/lib/proPlan';

/**
 * Current user's plan (free vs Uttar Pro) from their gift records.
 * Display-only — the worker re-validates entitlements server-side.
 * Returns null while loading, then a planSummary() result.
 */
export default function useProPlan() {
  const { user } = useAuth();
  const uid = user?.uid;
  const { data } = useQuery({
    queryKey: ['pro-plan', uid],
    enabled: Boolean(uid),
    staleTime: 60_000,
    queryFn: async () => {
      const readAll = async (name) => {
        try {
          const snap = await getDocs(collection(db, 'users', uid, name));
          return snap.docs.map((d) => ({ id: d.id, ...(d.data() || {}) }));
        } catch {
          return [];
        }
      };
      const [gifts, notifications] = await Promise.all([readAll('gifts'), readAll('notifications')]);
      let subscription = null;
      try {
        const snap = await getDoc(doc(db, 'users', uid, 'subscription', 'current'));
        if (snap.exists()) subscription = { id: snap.id, ...(snap.data() || {}) };
      } catch { /* no paid subscription yet */ }
      return planSummary(gifts, notifications, new Date(), subscription);
    },
  });
  return data || null;
}
