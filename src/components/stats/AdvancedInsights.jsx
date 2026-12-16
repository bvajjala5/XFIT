import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore/lite';
import { Crown, Download, Lock, TrendingUp } from 'lucide-react';
import { db } from '@/lib/firestore';
import { useAuth } from '@/lib/AuthContext';
import { coerceDate } from '@/lib/workoutLogs';
import { localDateStr } from '@/lib/utils';
import useProPlan from '@/hooks/useProPlan';
import GlassCard from '@/components/shared/GlassCard';
import { Button } from '@/components/ui/button';
import ProPaywallSheet from '@/components/profile/ProPaywallSheet';

const BAND_FILL = [
  { min: 75, cls: 'text-emerald-400' },
  { min: 50, cls: 'text-amber-400' },
  { min: -Infinity, cls: 'text-rose-400' },
];
const bandCls = (value) => BAND_FILL.find((b) => value >= b.min).cls;

function pearson(pairs) {
  const n = pairs.length;
  if (n < 8) return null;
  const meanX = pairs.reduce((s, p) => s + p[0], 0) / n;
  const meanY = pairs.reduce((s, p) => s + p[1], 0) / n;
  let num = 0;
  let denX = 0;
  let denY = 0;
  for (const [x, y] of pairs) {
    num += (x - meanX) * (y - meanY);
    denX += (x - meanX) ** 2;
    denY += (y - meanY) ** 2;
  }
  if (!denX || !denY) return null;
  return { r: num / Math.sqrt(denX * denY), n };
}

function leadingInt(value) {
  const match = String(value ?? '').match(/\d+(\.\d+)?/);
  return match ? Number(match[0]) : 0;
}

function csvCell(value) {
  const text = String(value ?? '');
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * Pro-tier analytics layer (Stats tab): 90-day readiness trend and
 * correlations, training volume, top PRs, and a CSV report export.
 * Free users see a locked teaser — existing basic stats stay free.
 */
export default function AdvancedInsights({ logs = [] }) {
  const { user, userData } = useAuth();
  const plan = useProPlan();
  const isPro = plan?.plan === 'pro';
  const [paywallOpen, setPaywallOpen] = useState(false);
  const [nowMs] = useState(() => Date.now());

  const { data: checkins = [], isLoading } = useQuery({
    queryKey: ['advanced-insights-checkins', user?.uid],
    queryFn: async () => {
      if (!user?.uid) return [];
      const snap = await getDocs(query(
        collection(db, 'users', user.uid, 'checkins'),
        orderBy('date', 'desc'),
        limit(90),
      ));
      return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    },
    enabled: !!user?.uid,
  });

  const analysis = useMemo(() => {
    const readiness = checkins
      .filter((c) => Number.isFinite(Number(c.readiness)))
      .map((c) => ({ date: c.date || c.id, value: Math.round(Number(c.readiness)) }))
      .sort((a, b) => String(a.date).localeCompare(String(b.date)));

    const correlations = [];
    const sleepPairs = checkins
      .filter((c) => Number.isFinite(Number(c.readiness)) && Number.isFinite(Number(c.sleepHours)))
      .map((c) => [Number(c.readiness), Number(c.sleepHours)]);
    const sleepCorr = pearson(sleepPairs);
    if (sleepCorr) correlations.push({ label: 'sleep', ...sleepCorr });
    const energyPairs = checkins
      .filter((c) => Number.isFinite(Number(c.readiness)) && Number.isFinite(Number(c.energy)))
      .map((c) => [Number(c.readiness), Number(c.energy)]);
    const energyCorr = pearson(energyPairs);
    if (energyCorr) correlations.push({ label: 'morning energy rating', ...energyCorr });
    correlations.sort((a, b) => Math.abs(b.r) - Math.abs(a.r));

    const cutoff30 = nowMs - 30 * 24 * 60 * 60 * 1000;
    let minutes30 = 0;
    let reps30 = 0;
    let tonnage30 = 0;
    let workouts30 = 0;
    const prByExercise = new Map();
    for (const log of logs || []) {
      const when = coerceDate(log?.completedDate || log?.completedAt || log?.createdAt);
      const in30 = when && when.getTime() >= cutoff30;
      if (in30) {
        workouts30 += 1;
        minutes30 += (Number(log?.duration_seconds) || 0) / 60;
        for (const set of Array.isArray(log?.sets) ? log.sets : []) {
          const reps = leadingInt(set?.reps);
          const weight = Number(set?.weight) || 0;
          reps30 += reps;
          tonnage30 += reps * weight;
          const name = String(set?.exercise || '').trim();
          if (name) {
            const cur = prByExercise.get(name) || { name, maxWeight: 0, maxReps: 0 };
            if (weight > cur.maxWeight) cur.maxWeight = weight;
            if (set?.mode === 'reps' && reps > cur.maxReps) cur.maxReps = reps;
            prByExercise.set(name, cur);
          }
        }
      }
    }
    const topPrs = [...prByExercise.values()]
      .filter((pr) => pr.maxWeight > 0 || pr.maxReps > 0)
      .sort((a, b) => (b.maxWeight - a.maxWeight) || (b.maxReps - a.maxReps))
      .slice(0, 5);

    const avgReadiness = readiness.length
      ? Math.round(readiness.reduce((s, e) => s + e.value, 0) / readiness.length)
      : null;

    return { readiness, correlations, workouts30, minutes30: Math.round(minutes30), reps30, tonnage30: Math.round(tonnage30), topPrs, avgReadiness };
  }, [checkins, logs, nowMs]);

  const exportCsv = () => {
    const rows = [['Uttar Fitness advanced insights report']];
    rows.push([]);
    rows.push(['Daily check-ins (last 90 days)']);
    rows.push(['Date', 'Readiness', 'Sleep (h)', 'Energy', 'Soreness', 'Stress'].map(csvCell).join(','));
    for (const c of [...checkins].reverse()) {
      rows.push([c.date || c.id, c.readiness ?? '', c.sleepHours ?? '', c.energy ?? '', c.soreness ?? '', c.stress ?? ''].map(csvCell).join(','));
    }
    rows.push([]);
    rows.push(['Workouts (last 90 days)']);
    rows.push(['Date', 'Workout', 'Minutes', 'Sets', 'Reps'].map(csvCell).join(','));
    const cutoff90 = Date.now() - 90 * 24 * 60 * 60 * 1000;
    for (const log of logs || []) {
      const when = coerceDate(log?.completedDate || log?.completedAt);
      if (!when || when.getTime() < cutoff90) continue;
      const reps = (Array.isArray(log?.sets) ? log.sets : []).reduce((s, set) => s + leadingInt(set?.reps), 0);
      rows.push([
        localDateStr(when),
        log?.workout_title || log?.title || '',
        Math.round((Number(log?.duration_seconds) || 0) / 60),
        Array.isArray(log?.sets) ? log.sets.length : 0,
        reps,
      ].map(csvCell).join(','));
    }
    const blob = new Blob([rows.map((r) => (Array.isArray(r) ? r.join('\n') : r)).join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `uttar-fitness-report-${localDateStr()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const chart = (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-sm font-semibold">Readiness — last 90 days</p>
        {analysis.avgReadiness != null && (
          <p className="text-[11px] text-muted-foreground">avg {analysis.avgReadiness}/100 · {analysis.readiness.length} check-ins</p>
        )}
      </div>
      {analysis.readiness.length ? (
        <svg viewBox="0 0 300 64" preserveAspectRatio="none" className="mt-2 h-16 w-full" role="img" aria-label={`Readiness trend over the last 90 days, average ${analysis.avgReadiness} of 100`}>
          {analysis.readiness.map((entry, i) => {
            const h = Math.max(3, entry.value * 0.6);
            const w = Math.max(1, 300 / analysis.readiness.length - 0.6);
            return <rect key={`${entry.date}-${i}`} x={i * (300 / analysis.readiness.length)} y={64 - h} width={w} height={h} rx={0.8} fill="currentColor" className={bandCls(entry.value)} />;
          })}
          {analysis.avgReadiness != null && (
            <line x1="0" x2="300" y1={64 - analysis.avgReadiness * 0.6} y2={64 - analysis.avgReadiness * 0.6} stroke="currentColor" strokeWidth="0.7" strokeDasharray="3 3" className="text-muted-foreground" />
          )}
        </svg>
      ) : (
        <p className="mt-2 text-xs text-muted-foreground">No check-ins in the last 90 days yet — complete a few daily check-ins and your trend appears here.</p>
      )}
    </div>
  );

  const body = (
    <>
      {chart}
      {analysis.correlations.length > 0 && (
        <div className="space-y-1">
          <p className="text-sm font-semibold">Patterns spotted</p>
          {analysis.correlations.slice(0, 2).map((c) => (
            <p key={c.label} className="flex items-start gap-1.5 text-xs leading-relaxed text-muted-foreground">
              <TrendingUp className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent-ink" aria-hidden="true" />
              <span>
                Readiness tracks with <span className="font-semibold text-foreground">{c.label}</span> across {c.n} check-ins (correlation {c.r.toFixed(2)}). Correlation isn't causation — just a pattern in your data.
              </span>
            </p>
          ))}
        </div>
      )}
      <div className="grid grid-cols-3 gap-2 text-center">
        {[
          ['Workouts (30d)', analysis.workouts30],
          ['Minutes (30d)', analysis.minutes30],
          ['Reps (30d)', analysis.reps30],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl bg-secondary/40 px-2 py-2.5">
            <p className="text-base font-black tabular-nums">{value}</p>
            <p className="text-[10px] font-medium text-muted-foreground">{label}</p>
          </div>
        ))}
      </div>
      {analysis.topPrs.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-sm font-semibold">Top personal records</p>
          {analysis.topPrs.map((pr) => (
            <div key={pr.name} className="flex items-baseline justify-between gap-3 text-xs">
              <span className="min-w-0 truncate">{pr.name}</span>
              <span className="shrink-0 font-semibold tabular-nums">
                {pr.maxWeight > 0 ? `${pr.maxWeight} ${userData?.weight_unit === 'kg' ? 'kg' : 'lb'}` : ''}
                {pr.maxWeight > 0 && pr.maxReps > 0 ? ' × ' : ''}
                {pr.maxReps > 0 ? `${pr.maxReps} reps` : ''}
              </span>
            </div>
          ))}
        </div>
      )}
      <Button type="button" variant="secondary" className="w-full rounded-xl" onClick={exportCsv}>
        <Download className="h-4 w-4" /> Export report (CSV)
      </Button>
    </>
  );

  return (
    <GlassCard className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-bold">
          <Crown className="h-4 w-4 text-amber-500" aria-hidden="true" /> Advanced insights
        </h3>
        {isPro ? (
          <span className="rounded-full bg-amber-400/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-600 dark:text-amber-400">Pro</span>
        ) : (
          <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-accent-ink">Pro feature</span>
        )}
      </div>

      {isLoading ? (
        <div className="h-24 animate-pulse rounded-xl bg-secondary/40" aria-hidden="true" />
      ) : isPro ? (
        body
      ) : (
        <div className="relative">
          <div className="pointer-events-none select-none opacity-60 blur-[3px]" aria-hidden="true">{body}</div>
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-4 text-center">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/15 text-accent-ink">
              <Lock className="h-5 w-5" aria-hidden="true" />
            </span>
            <p className="text-sm font-bold">Advanced Insights is a Pro feature</p>
            <p className="max-w-xs text-[11px] leading-relaxed text-muted-foreground">
              90-day readiness trends, pattern correlations, volume &amp; PR analytics, and report export.
            </p>
            <Button type="button" size="sm" className="mt-1 rounded-xl" onClick={() => setPaywallOpen(true)}>
              <Crown className="h-3.5 w-3.5" /> See Uttar Pro
            </Button>
          </div>
        </div>
      )}

      <ProPaywallSheet
        open={paywallOpen}
        onClose={() => setPaywallOpen(false)}
        email={userData?.email || user?.email || ''}
        isPro={isPro}
        proUntil={plan?.proUntil || null}
        daysLeft={plan?.daysLeft || 0}
      />
    </GlassCard>
  );
}
