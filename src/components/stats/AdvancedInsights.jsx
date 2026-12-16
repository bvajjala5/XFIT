import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore/lite';
import { Crown, Download, Lock, TrendingUp, ChevronLeft, ChevronRight } from 'lucide-react';
import { db } from '@/lib/firestore';
import { useAuth } from '@/lib/AuthContext';
import { coerceDate } from '@/lib/workoutLogs';
import { localDateStr } from '@/lib/utils';
import {
  consistencyAndSpacing,
  correlationPatterns,
  leadingInt,
  readinessAfterVolume,
  recoveryWindow,
  workloadRatio,
} from '@/lib/advancedInsightsCalc';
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

function csvCell(value) {
  const text = String(value ?? '');
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function InsightRow({ label, value, pill, detail }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl bg-secondary/40 p-3">
      <div className="min-w-0">
        <p className="text-[11px] font-semibold text-muted-foreground">{label}</p>
        <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">{detail}</p>
      </div>
      <div className="shrink-0 text-right">
        <p className="text-lg font-black tabular-nums leading-tight">{value}</p>
        {pill && (
          <span className="mt-1 inline-block rounded-full bg-primary/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-accent-ink">
            {pill}
          </span>
        )}
      </div>
    </div>
  );
}

const ACWR_ZONES = {
  optimal: 'Optimal zone',
  caution: 'Caution',
  overreaching: 'Overreaching',
  building: 'Building back',
  insufficient: 'Needs history',
};

/**
 * Pro-tier analytics layer (Stats tab). All formulas live in
 * advancedInsightsCalc.js (unit-tested); this component only renders.
 * Free users see a locked teaser — existing basic stats stay free.
 */
export default function AdvancedInsights({ logs = [] }) {
  const { user, userData } = useAuth();
  const plan = useProPlan();
  const isPro = plan?.plan === 'pro';
  const [paywallOpen, setPaywallOpen] = useState(false);
  const [chartWindow, setChartWindow] = useState(0); // 0 = most recent 14 days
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
    const now = new Date(nowMs);
    const readiness = checkins
      .filter((c) => Number.isFinite(Number(c.readiness)))
      .map((c) => ({ date: c.date || c.id, value: Math.round(Number(c.readiness)) }))
      .sort((a, b) => String(a.date).localeCompare(String(b.date)));

    const cutoff30 = nowMs - 30 * 24 * 60 * 60 * 1000;
    let minutes30 = 0;
    let reps30 = 0;
    let workouts30 = 0;
    const prByExercise = new Map();
    for (const log of logs || []) {
      const when = coerceDate(log?.completedDate || log?.completedAt || log?.createdAt);
      if (!when || when.getTime() < cutoff30) continue;
      workouts30 += 1;
      minutes30 += (Number(log?.duration_seconds) || 0) / 60;
      for (const set of Array.isArray(log?.sets) ? log.sets : []) {
        const reps = leadingInt(set?.reps);
        const weight = Number(set?.weight) || 0;
        reps30 += reps;
        const name = String(set?.exercise || '').trim();
        if (name) {
          const cur = prByExercise.get(name) || { name, maxWeight: 0, maxReps: 0 };
          if (weight > cur.maxWeight) cur.maxWeight = weight;
          if (set?.mode === 'reps' && reps > cur.maxReps) cur.maxReps = reps;
          prByExercise.set(name, cur);
        }
      }
    }
    const topPrs = [...prByExercise.values()]
      .filter((pr) => pr.maxWeight > 0 || pr.maxReps > 0)
      .sort((a, b) => (b.maxWeight - a.maxWeight) || (b.maxReps - a.maxReps))
      .slice(0, 5);
    // PRs should consider all history, not only the last 30 days: rescan all logs.
    const allPrs = new Map();
    for (const log of logs || []) {
      for (const set of Array.isArray(log?.sets) ? log.sets : []) {
        const name = String(set?.exercise || '').trim();
        if (!name) continue;
        const reps = leadingInt(set?.reps);
        const weight = Number(set?.weight) || 0;
        const cur = allPrs.get(name) || { name, maxWeight: 0, maxReps: 0 };
        if (weight > cur.maxWeight) cur.maxWeight = weight;
        if (set?.mode === 'reps' && reps > cur.maxReps) cur.maxReps = reps;
        allPrs.set(name, cur);
      }
    }
    const topPrsAllTime = [...allPrs.values()]
      .filter((pr) => pr.maxWeight > 0 || pr.maxReps > 0)
      .sort((a, b) => (b.maxWeight - a.maxWeight) || (b.maxReps - a.maxReps))
      .slice(0, 5);

    const avgReadiness = readiness.length
      ? Math.round(readiness.reduce((s, e) => s + e.value, 0) / readiness.length)
      : null;

    return {
      readiness,
      avgReadiness,
      correlations: correlationPatterns(checkins),
      volumeInsight: readinessAfterVolume(checkins, logs),
      acwr: workloadRatio(logs, now),
      recovery: recoveryWindow(checkins, logs, now),
      consistency: consistencyAndSpacing(checkins, logs, now),
      workouts30,
      minutes30: Math.round(minutes30),
      reps30,
      topPrs: topPrsAllTime.length ? topPrsAllTime : topPrs,
    };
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

  const fmtDay = (key) => {
    const d = new Date(`${key}T12:00:00`);
    return Number.isNaN(d.getTime()) ? key : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  };

  const readinessByDate = new Map(analysis.readiness.map((e) => [e.date, e.value]));
  const todayKey = localDateStr(new Date(nowMs));
  const CHART_PAGE_DAYS = 14;
  const chartPages = Math.ceil(90 / CHART_PAGE_DAYS);
  const pageEnd = 90 - chartWindow * CHART_PAGE_DAYS;
  const pageStart = Math.max(0, pageEnd - CHART_PAGE_DAYS);
  const daySlots = Array.from({ length: pageEnd - pageStart }, (_, i) => {
    const key = localDateStr(new Date(nowMs - (pageEnd - 1 - i) * 24 * 60 * 60 * 1000));
    return {
      key,
      value: readinessByDate.get(key) ?? null,
      isToday: key === todayKey,
      label: new Date(`${key}T12:00:00`).toLocaleDateString(undefined, { weekday: 'narrow' }),
    };
  });

  const chart = (
    <div>
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold">Readiness — last 90 days</p>
        <div className="flex items-center gap-1.5">
          {analysis.avgReadiness != null && (
            <p className="mr-1 hidden text-[11px] text-muted-foreground min-[420px]:block">avg {analysis.avgReadiness}/100 · {analysis.readiness.length} check-ins</p>
          )}
          <button type="button" aria-label="Show earlier days" disabled={pageStart === 0}
            onClick={() => setChartWindow((w) => Math.min(chartPages - 1, w + 1))}
            className="icon-button flex h-8 w-8 items-center justify-center rounded-full disabled:opacity-40">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button type="button" aria-label="Show newer days" disabled={chartWindow === 0}
            onClick={() => setChartWindow((w) => Math.max(0, w - 1))}
            className="icon-button flex h-8 w-8 items-center justify-center rounded-full disabled:opacity-40">
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
      {analysis.readiness.length ? (
        <>
          <div key={chartWindow} className="mt-2 flex items-end gap-[3px]" role="img" aria-label={`Readiness ${fmtDay(daySlots[0]?.key || '')} to ${fmtDay(daySlots[daySlots.length - 1]?.key || '')}, average ${analysis.avgReadiness} of 100`}>
            {daySlots.map((slot, i) => (
              <div key={slot.key} className="flex min-w-0 flex-1 flex-col items-center gap-1">
                <span className={`h-3 text-[9px] font-semibold tabular-nums ${slot.isToday ? 'text-accent-ink' : 'text-muted-foreground'}`}>{slot.value ?? '\u2013'}</span>
                <div
                  title={slot.value != null ? `${fmtDay(slot.key)}: readiness ${slot.value}` : `${fmtDay(slot.key)}: no check-in`}
                  className={`flex h-14 w-full items-end overflow-hidden rounded-md bg-secondary/50 ${slot.isToday ? 'ring-1 ring-primary/50' : ''}`}
                >
                  {slot.value != null && (
                    <div className={`adv-bar-fill w-full rounded-md ${bandCls(slot.value)}`} style={{ height: `${Math.max(10, slot.value)}%`, animationDelay: `${i * 45}ms` }} />
                  )}
                </div>
                <span className={`h-3 text-[9px] ${slot.isToday ? 'font-bold text-foreground' : 'text-muted-foreground'}`}>{slot.isToday ? 'Today' : slot.label}</span>
              </div>
            ))}
          </div>
          <p className="mt-1 text-center text-[10px] text-muted-foreground">
            {fmtDay(daySlots[0].key)} \u2013 {fmtDay(daySlots[daySlots.length - 1].key)}
          </p>
        </>
      ) : (
        <p className="mt-2 text-xs text-muted-foreground">No check-ins in the last 90 days yet — complete a few daily check-ins and your trend appears here.</p>
      )}
    </div>
  );

  const v = analysis.volumeInsight;
  const volumeBanner = v && (
    <div className="flex items-start gap-2 rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-xs leading-relaxed">
      <TrendingUp className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
      <span>
        {v.diff > 0 ? (
          <>Your readiness <strong>drops {v.pct}%</strong> the day after high-volume sessions (avg {v.highAvg} vs {v.moderateAvg} after moderate days) — consider lighter mobility work after heavy volume days.</>
        ) : v.diff < 0 ? (
          <>Your readiness holds up well after heavy days (avg {v.highAvg} vs {v.moderateAvg} after moderate days) — recovery is keeping pace.</>
        ) : (
          <>Readiness is about the same after heavy and moderate days in your data (avg {v.highAvg}) — volume alone isn&rsquo;t dragging you down.</>
        )}
      </span>
    </div>
  );

  const acwr = analysis.acwr;
  const recovery = analysis.recovery;
  const consistency = analysis.consistency;

  const body = (
    <>
      {chart}
      {volumeBanner}
      {analysis.correlations.length > 0 && (
        <div className="space-y-1">
          <p className="text-sm font-semibold">Patterns spotted</p>
          {analysis.correlations.slice(0, 2).map((c) => (
            <p key={c.label} className="flex items-start gap-1.5 text-xs leading-relaxed text-muted-foreground">
              <TrendingUp className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent-ink" aria-hidden="true" />
              <span>
                Readiness tracks with <span className="font-semibold text-foreground">{c.label}</span> across {c.n} check-ins (correlation {c.r.toFixed(2)}). Correlation isn&rsquo;t causation — just a pattern in your data.
              </span>
            </p>
          ))}
        </div>
      )}
      <div className="space-y-2">
        <InsightRow
          label="Strain balance (7d vs 28d)"
          value={acwr.ratio != null ? `${acwr.ratio}x` : '—'}
          pill={ACWR_ZONES[acwr.zone]}
          detail={acwr.ratio != null
            ? `Last 7 days: ${acwr.acute} min vs your usual ${acwr.chronicWeekly} min/week. Sweet spot is 0.8–1.3x; above 1.5x signals overreaching.`
            : `Log workouts for a few weeks and your strain balance appears here (last 7 days vs your 28-day baseline).`}
        />
        <InsightRow
          label="Recovery window"
          value={{ peak: 'Peak window', deload: 'Deload', easy: 'Easy day', steady: 'Moderate', unknown: '\u2014' }[recovery.status] || '—'}
          pill={recovery.gainPct != null && recovery.gainPct > 0 ? `+${recovery.gainPct}% after rest` : null}
          detail={recovery.detail}
        />
        <InsightRow
          label="Consistency (28d)"
          value={`${consistency.score}/100`}
          pill={consistency.spacing ? `${consistency.spacing.diff > 0 ? '+' : ''}${consistency.spacing.diff} pts spaced` : null}
          detail={consistency.spacing
            ? `Your readiness averages ${consistency.spacing.spacedAvg} on strength days spaced 48h+ apart vs ${consistency.spacing.closeAvg} when closer together.`
            : `${consistency.activeDays} of the last 28 days had a check-in or workout. Space strength days 48h apart — the pattern shows after a few weeks of data.`}
        />
      </div>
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
    <GlassCard data-tour="advanced-insights" className="space-y-4">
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
              90-day readiness trends, pattern correlations, strain balance, and report export.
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
