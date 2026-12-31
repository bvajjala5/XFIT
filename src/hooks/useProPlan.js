import { useQuery } from '@tanstack/react-query';
import { collection, doc, getDoc, getDocs } from 'firebase/firestore/lite';
import { db } from '@/lib/firestore';
import { useAuth } from '@/lib/AuthContext';
import { planSummary } from '@/lib/proPlan';
import { proPlanQueryKey } from '@/lib/proPlanRefresh';

// Short stale window: gifts/subscriptions are accepted elsewhere (another
// device, admin hub) and the worker is authoritative, so the display should
// catch up quickly on mount, window focus, reconnect and explicit refresh.
const PRO_PLAN_STALE_MS = 15_000;

async function fetchProPlan(uid) {
  const readAll = async (name) => {
    const snap = await getDocs(collection(db, 'users', uid, name));
    return snap.docs.map((d) => ({ ...d.data(), id: d.id }));
  };
  // Network errors should retry and keep the last confirmed display.
  // An empty collection or missing subscription is a successful read.
  const [gifts, notifications, current] = await Promise.all([
    readAll('gifts'), readAll('notifications'),
    getDoc(doc(db, 'users', uid, 'subscription', 'current')),
  ]);
  const subscription = current.exists() ? current.data() : null;
  return planSummary(gifts, notifications, new Date(), subscription);
}

/**
 * Current user's plan (free vs Uttar Pro) from their gift records.
 * Display-only — the worker re-validates entitlements server-side.
 * Returns null while loading, then a planSummary() result.
 *
 * The query is keyed by the signed-in uid, so signing in as another user
 * never shows the previous account's plan; when the uid changes or signs
 * out, the previous account's cached plan is dropped.
 */
export default function useProPlan() {
  const { user } = useAuth();
  const uid = user?.uid || null;
  const { data } = useQuery({
    queryKey: proPlanQueryKey(uid),
    enabled: Boolean(uid),
    staleTime: PRO_PLAN_STALE_MS,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: true,
    queryFn: () => {
      if (!uid) return null;
      return fetchProPlan(uid);
    },
  });
  return uid ? (data || null) : null;
}
