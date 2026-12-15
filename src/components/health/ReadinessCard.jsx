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
        waterGoal: Number(localStorage.getItem('xfit_water_goal')) || 8,
      })
    : null;

  const trend = recent
    .filter((c) => Number.isFinite(Number(c.readiness)))
    .slice(0, 7)
    .reverse();

  if (isLoading) {
    return <div className="h-40 animate-pulse rounded-3xl bg-secondary/40" />;
  }

  return (
    <section data-tour="readiness" className="glass rounded-3xl p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <Gauge className="text-accent-ink h-4 w-4" aria-hidden="true" />
          <div>
            <h2 className="text-sm font-bold">Readiness</h2>
            <p className="text-[11px] text-muted-foreground">From today&rsquo;s check-in</p>
          </div>
        </div>
        {hasScore ? (
          <span className={`text-xs font-semibold ${band.tone}`}>{band.label}</span>
        ) : null}
      </div>

      {hasScore ? (
        <>
          <div className="mt-4 flex items-end gap-2">
            <span className="text-5xl font-black leading-none tabular-nums">{score}</span>
            <span className="pb-1 text-sm text-muted-foreground">/100</span>
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-secondary">
            <div className={`h-full rounded-full ${band.bar} transition-all duration-700`} style={{ width: `${score}%` }} />
          </div>
          <p className="mt-3 text-xs leading-relaxed text-muted-foreground">{advice?.body || 'Use this to decide how hard to push today.'}</p>

          <div className="mt-3 flex flex-wrap gap-1.5">
            {current.sleepHours != null && <Chip>Sleep {Number(current.sleepHours)}h</Chip>}
            {energyLabel(current.energy) && <Chip>Energy {energyLabel(current.energy)}</Chip>}
            {sorenessLabel(current.soreness) && <Chip>Soreness {sorenessLabel(current.soreness)}</Chip>}
            {stressLabel(current.stress) && <Chip>Stress {stressLabel(current.stress)}</Chip>}
            {current.jointPain && <Chip>Joint pain</Chip>}
          </div>

          {trend.length > 1 && (
            <div className="mt-4">
              <div className="flex items-end gap-1.5" aria-hidden="true">
                {trend.map((entry) => {
                  const value = Number(entry.readiness);
                  const entryBand = bandFor(value);
                  return (
                    <div key={entry.id} className="flex min-w-0 flex-1 flex-col items-center gap-1">
                      <div className="flex h-10 w-full items-end justify-center rounded-md bg-secondary/50">
                        <div className={`w-full rounded-md ${entryBand.bar}`} style={{ height: `${Math.max(8, value)}%` }} />
                      </div>
                      <span className="text-[9px] text-muted-foreground">{weekday(entry.date || entry.id)}</span>
                    </div>
                  );
                })}
              </div>
              <p className="mt-1 text-[10px] text-muted-foreground">Last {trend.length} check-ins</p>
            </div>
          )}
        </>
      ) : (
        <>
          <p className="mt-3 text-sm text-muted-foreground">
            Answer the 20-second daily check-in and your readiness score appears here and in Uttar AI&rsquo;s advice.
          </p>
        </>
      )}

      <button
        type="button"
        onClick={onCheckin}
        className="mt-4 inline-flex min-h-[40px] items-center justify-center rounded-xl border border-primary/35 bg-primary/10 px-3.5 text-xs font-bold text-accent-ink transition-colors hover:bg-primary/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
      >
        {hasScore ? 'Update check-in' : 'Start check-in'}
      </button>
    </section>
  );
}

function Chip({ children }) {
  return (
    <span className="rounded-full border border-border/60 bg-secondary/50 px-2 py-1 text-[10px] font-medium text-muted-foreground">
      {children}
    </span>
  );
}

const ENERGY = ['Drained', 'Low', 'Okay', 'Good', 'Charged'];
const SORENESS = ['None', 'Light', 'Some', 'Sore', 'Very sore'];
const STRESS = ['Calm', 'Okay', 'Tense', 'Stressed', 'High'];

const label = (list, value) => (
  Number.isInteger(value) && list[value - 1] ? list[value - 1] : null
);
const energyLabel = (value) => label(ENERGY, value);
const sorenessLabel = (value) => label(SORENESS, value);
const stressLabel = (value) => label(STRESS, value);
