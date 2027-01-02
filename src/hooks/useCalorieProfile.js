import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore/lite';
import { db } from '@/lib/firestore';
import { getAgeBracket } from '@/lib/ageGate';
import { weightUnit } from '@/lib/accountStorage';
import { weightKgFromProfile } from '@/lib/workoutCalories';
import { ageFromBirthday } from '@/lib/profileBio';

// Share Health's existing per-account query. Never copy measurements or the
// device age gate into the auth cache, workout log or AI context.
export function useCalorieProfile(profile) {
  const uid = profile?.id;
  const { data } = useQuery({
    queryKey: ['weight-logs', uid],
    enabled: !!uid,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const logs = await getDocs(query(collection(db, 'users', uid, 'weightLogs'), orderBy('date', 'desc'), limit(30)));
      return logs.docs.map(d => ({ id: d.id, ...d.data() })).reverse();
    },
  });
  return useMemo(() => {
    const latest = data?.at(-1);
    const logged = Number(latest?.value) > 0
      ? { weight: latest.value, weight_unit: latest.unit || weightUnit(uid, profile?.weight_unit) } : null;
    const birthdayAge = ageFromBirthday(profile?.birthday);
    return {
      ...profile,
      age: birthdayAge ?? (Number(profile?.age) > 0 ? Number(profile.age) : (getAgeBracket() === '13-17' ? 17 : undefined)),
      weight_kg: weightKgFromProfile(logged || profile),
    };
  }, [profile, data, uid]);
}
