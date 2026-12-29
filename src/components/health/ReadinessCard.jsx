import { useAuth } from '@/lib/AuthContext'
import { hydrateProfileGoals } from '@/lib/profileGoals'
import { useQuery } from '@tanstack/react-query';
import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore/lite';
import { Gauge } from 'lucide-react';
import { db } from '@/lib/firestore';
import { localDateStr } from '@/lib/utils';
import { checkinAdvice } from '@/lib/checkinInsight';

const BANDS = {
  high: { label: 'Ready to push', tone: 'text-emerald-400', bar: 'bg-emerald-400' },
  steady: { label: 'Good to train', tone: 'text-amber-400', bar: 'bg-amber-400' },
  low: { label: 'Take it easier', tone: 'text-rose-400', bar: 'bg-rose-400' },
};

function bandFor(score) {
  if (score >= 75) return BANDS.high;
  if (score >= 50) return BANDS.steady;
  return BANDS.low;
}

const weekday = (date) => {
  if (!date) return '';
  const parsed = new Date(`${date}T12:00:00`);
  return Number.isNaN(parsed.getTime()) ? '' : parsed.toLocaleDateString('en', { weekday: 'narrow' });
};

/**
 * Today's check-in readiness, surfaced where people look at health numbers.
 * The score is calculated at check-in time and stored with the check-in; this
 * card only reads it. Uttar AI receives the same score as a bucket, never the
 * raw answers.
 */
export default function ReadinessCard({ userId, onCheckin }) {
  const { userData } = useAuth()
  const today = localDateStr();
  const { data: recent = [], isLoading } = useQuery({
    queryKey: ['checkin-readiness', userId],
    queryFn: async () => {
      const snap = await getDocs(query(
        collection(db, 'users', userId, 'checkins'),
        orderBy('date', 'desc'),
        limit(7),
      ));
      return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    },
    enabled: !!userId,
  });

  const current = recent.find((c) => c.id === today || c.date === today);
  const score = Number(current?.readiness);
  const hasScore = Number.isFinite(score);
  const band = hasScore ? bandFor(score) : null;
  const advice = hasScore
    ? checkinAdvice({
        ...current,
        score,
        food: current.nutritionOnTrack,
        waterGoal: hydrateProfileGoals(userData?.goals).daily_water.current,
      })
    : null;

  // Fixed last-7-days axis (today last): every day gets a slot, missing
  // check-ins render as empty tracks instead of silently stretching the
  // present bars across the whole card.
  const byDate = new Map(recent.map((c) => [c.date || c.id, c]));
  const trendSlots = Array.from({ length: 7 }, (_, i) => {
    const day = new Date();
    day.setDate(day.getDate() - (6 - i));
    const key = localDateStr(day);
    const entry = byDate.get(key);
    const value = entry ? Number(entry.readiness) : NaN;
    return {
      key,
      value: Number.isFinite(value) ? Math.round(value) : null,
      isToday: key === today,
      label: weekday(key),
    };
  });
  const trendLabel = trendSlots
    .map((slot) => `${slot.isToday ? 'Today' : slot.label} ${slot.value ?? 'no check-in'}`)
    .join(', ');

  if (isLoading) {
    return <div className="h-40 animate-pulse rounded-3xl bg-secondary/40" />;
  }

  return (
    <section data-tour="readiness" className="glass rounded-2xl p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <Gauge className="text-accent-ink h-4 w-4 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <h2 className="text-sm font-bold">Readiness</h2>
            <p className="text-[11px] leading-snug text-muted-foreground">{hasScore ? (advice?.body || band.label) : "From today's check-in"}</p>
          </div>
        </div>
        {hasScore ? (
          <div className="text-right shrink-0">
            <div className="flex items-baseline gap-1 justify-end">
              <span className="text-2xl font-black leading-none tabular-nums">{score}</span>
              <span className="text-[11px] text-muted-foreground">/100</span>
            </div>
            <span className={`text-[11px] font-semibold ${band.tone}`}>{band.label}</span>
          </div>
        ) : null}
      </div>

      {hasScore ? (
        <>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-secondary">
            <div className={`h-full rounded-full ${band.bar} transition-all duration-700`} style={{ width: `${score}%` }} />
          </div>
          <div className="mt-3 flex items-center justify-between gap-3">
            <p className="text-[10px] font-medium text-muted-foreground">Last 7 days</p>
            <p className="text-[10px] text-muted-foreground">– = no check-in</p>
          </div>
          <div className="mt-1.5 flex items-end justify-center gap-2.5" role="img" aria-label={`Readiness over the last 7 days: ${trendLabel}`}>
            {trendSlots.map((slot) => {
              const slotBand = slot.value != null ? bandFor(slot.value) : null;
              return (
                <div key={slot.key} className="flex w-8 flex-col items-center gap-1">
                  <span className={`text-[9px] font-semibold tabular-nums ${slot.isToday ? 'text-accent-ink' : 'text-muted-foreground'}`}>{slot.value ?? '\u2013'}</span>
                  <div className={`flex h-14 w-3.5 items-end overflow-hidden rounded-md bg-secondary/60 ${slot.isToday ? 'ring-1 ring-primary/50' : ''}`}>
                    {slotBand && <div className={`w-full rounded-md ${slotBand.bar}`} style={{ height: `${Math.max(10, slot.value)}%` }} />}
                  </div>
                  <span className={`text-[9px] ${slot.isToday ? 'font-bold text-foreground' : 'text-muted-foreground'}`}>{slot.isToday ? 'Today' : slot.label}</span>
                </div>
              );
            })}
          </div>
        </>
      ) : (
        <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
          Do your daily check-in to get a readiness score and training suggestion.
        </p>
      )}

      <button
        type="button"
        onClick={onCheckin}
        className="mt-3 inline-flex min-h-[36px] items-center justify-center rounded-xl border border-primary/30 bg-primary/10 px-3 text-[11px] font-bold text-accent-ink transition-colors hover:bg-primary/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
      >
        {hasScore ? 'Update check-in' : 'Start check-in'}
      </button>
    </section>
  );
}

