import AdvancedInsights from '@/components/stats/AdvancedInsights';
import MuscleBodyMap from '@/components/stats/MuscleBodyMap';
import { useMemo, useState } from 'react';
import { useAuth } from '@/lib/AuthContext';
import { Link } from 'react-router-dom';
import useWorkoutLogs from '@/hooks/useWorkoutLogs';
import { useQuery } from '@tanstack/react-query';
import { collection, getDocs } from 'firebase/firestore/lite';
import { db } from '@/lib/firestore';
import { AreaChart, Area, BarChart, Bar, ResponsiveContainer, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { Trophy, Flame, Calendar, Clock, TrendingUp, Zap } from 'lucide-react';
import { motion } from 'framer-motion';
import { calcStreak, startOfLocalWeek } from '@/lib/utils';
import {
  filterWorkoutLogsByRange,
  previousWeekWorkoutLogs,
  STATS_RANGES,
} from '@/lib/workoutInsightFacts';
import {
  buildDailyData,
  buildMonthlyData,
  buildRecentWeeks,
  buildWeeklyData,
} from '@/lib/statsSeries';
import Badges from '@/components/shared/Badges';
import GoalsCard from '@/components/stats/GoalsCard';
import StatsInsight from '@/components/stats/StatsInsight';

const TYPE_COLORS = {
  strength: '#60a5fa', hiit: '#f87171', cardio: '#4ade80',
  yoga: '#c084fc', mobility: '#fbbf24', full_body: '#fb923c', other: '#94a3b8',
};

const METRIC_UNITS = { workouts: 'workouts', calories: 'cal', minutes: 'min' };

const metricUnit = (value, key) => {
  if (key === 'workouts') return value === 1 ? 'workout' : 'workouts';
  return METRIC_UNITS[key] || key;
};

const CustomTooltip = ({ active, payload }) => {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload;
  return (
    <div className="rounded-xl border border-border bg-card px-3 py-2 text-xs shadow-xl">
      <p className="mb-1 font-medium text-muted-foreground">{row?.fullLabel || row?.label}</p>
      {payload.map(p => (
        <p key={p.dataKey} className="font-semibold" style={{ color: p.color }}>
          {p.value} {metricUnit(p.value, p.dataKey)}
        </p>
      ))}
    </div>
  );
};


export default function Stats({ embedded = false } = {}) {
  const { user, userData } = useAuth();
  const [range, setRange] = useState('week');
  const [metric, setMetric] = useState('workouts');

  const { logs, isError: logsError, isLoading, refetch } = useWorkoutLogs();
  const { data: externalWorkouts = [] } = useQuery({
    queryKey: ['external-workouts', user?.uid],
    queryFn: async () => {
      const snap = await getDocs(collection(db, 'users', user.uid, 'externalWorkouts'));
      return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    },
    enabled: !!user?.uid,
    staleTime: 60 * 1000,
  });

  const rangeLabel = STATS_RANGES.find(r => r.key === range)?.label || 'This week';
  const rangeLogs = useMemo(() => filterWorkoutLogsByRange(logs, range), [logs, range]);
  const rangeExternal = useMemo(() => {
    return externalWorkouts.filter((w) => {
      if (w?.status !== 'counted') return false;
      const d = w?.startAt ? new Date(w.startAt) : (w?.date ? new Date(`${w.date}T00:00:00`) : null);
      if (!d || Number.isNaN(d.getTime())) return false;
      return filterWorkoutLogsByRange([{ completedDate: d }], range).length > 0;
    });
  }, [externalWorkouts, range]);
  // Current streak is always live, not a range statistic.
  const streak = calcStreak(logs);
  const now = new Date();
  const chartStart = range === 'week'
    ? startOfLocalWeek(now)
    : range === 'month'
      ? new Date(now.getFullYear(), now.getMonth(), 1)
      : now;
  const dailyData = range === 'all' ? buildMonthlyData(rangeLogs) : buildDailyData(rangeLogs, chartStart);
  const activityUnit = range === 'all' ? 'month' : 'day';
  const allWeeklyData = buildWeeklyData(rangeLogs);
  // The weekly trend is a recent-history view, so it keeps the last eight
  // calendar weeks regardless of the range selector above (which drives the
  // tiles and daily activity chart). Empty weeks render as zero bars.
  const weeklyData = buildRecentWeeks(logs, 8);
  const hasWeeklyVolume = weeklyData.some(w => w.workouts > 0);
  const totalMins = Math.round(rangeLogs.reduce((s, l) => s + (l.duration_seconds || 0), 0) / 60) + Math.round(rangeExternal.reduce((s, w) => s + (Number(w.durationSeconds) || 0), 0) / 60);
  const totalCals = rangeLogs.reduce((s, l) => s + (l.calories_burned || 0), 0) + rangeExternal.reduce((s, w) => s + (Number(w.activeCalories) || 0), 0);
  const bestWeek = Math.max(...allWeeklyData.map(w => w.workouts), 0);
  const previousWeekWorkouts = previousWeekWorkoutLogs(logs).length;

  const typeCounts = {};
  rangeLogs.forEach(l => { const t = l.workout_type || 'other'; typeCounts[t] = (typeCounts[t] || 0) + 1; });
  rangeExternal.forEach(l => { const t = l.mappedType || 'other'; typeCounts[t] = (typeCounts[t] || 0) + 1; });
  const typeEntries = Object.entries(typeCounts).sort((a, b) => b[1] - a[1]);
  const maxTypeCount = Math.max(...typeEntries.map(e => e[1]), 1);

  const recentExternal = useMemo(() => {
    return externalWorkouts
      .filter((w) => {
        const d = w?.startAt ? new Date(w.startAt) : (w?.date ? new Date(`${w.date}T00:00:00`) : null);
        if (!d || Number.isNaN(d.getTime())) return false;
        return filterWorkoutLogsByRange([{ completedDate: d }], range).length > 0;
      })
      .map((w) => ({
        id: `ext_${w.id}`,
        _external: true,
        _status: w.status || 'counted',
        _reason: w.reason || null,
        _source: w.source === 'apple_health' ? 'Apple Health' : w.source === 'health_connect' ? 'Health Connect' : 'Health app',
        workout_title: (w.mappedType || 'Workout').replace('_', ' '),
        workout_type: w.mappedType || 'other',
        completedDate: w.startAt ? new Date(w.startAt) : (w.date ? new Date(`${w.date}T00:00:00`) : new Date()),
        duration_seconds: Number(w.durationSeconds) || 0,
        calories_burned: Number(w.activeCalories) || 0,
      }));
  }, [externalWorkouts, range]);

  const recentMerged = useMemo(() => {
    const native = rangeLogs.map((l) => ({ ...l, _external: false, _status: 'counted', completedDate: l.completedDate || (l.completedAt?.toDate ? l.completedAt.toDate() : new Date(l.completedAt || 0)) }));
    return [...native, ...recentExternal].sort((a,b)=> (b.completedDate?.getTime?.()||0) - (a.completedDate?.getTime?.()||0)).slice(0,6);
  }, [rangeLogs, recentExternal]);

  if (isLoading) return <p className="p-5 text-sm" role="status">Loading workout stats…</p>
  const content = (
    <>
      {logsError && <p role="alert" className="mb-4 rounded-2xl border border-destructive/30 bg-destructive/10 px-4 py-2 text-xs text-destructive">Couldn&rsquo;t load workouts right now. Check your connection. <button className="min-h-11 underline" onClick={() => refetch()}>Try again</button></p>}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">Showing <span className="font-bold text-foreground">{rangeLabel}</span></p>
        <div className="flex gap-1 rounded-xl bg-secondary/50 p-1" role="group" aria-label="Stats date range">
          {STATS_RANGES.map(r => (
            <button key={r.key} type="button" onClick={() => setRange(r.key)} aria-pressed={range === r.key}
              className={`min-h-[36px] rounded-lg px-3 text-[11px] font-semibold transition-all ${range === r.key ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}>
              {r.label}
            </button>
          ))}
        </div>
      </div>

      <StatsInsight
        logs={rangeLogs}
        allLogs={logs}
        rangeLabel={rangeLabel}
        userData={userData}
        bestWeek={bestWeek}
        previousWeekWorkouts={previousWeekWorkouts}
        totalMinutes={totalMins}
      />

      <AdvancedInsights logs={logs} />

      <div data-tour="stats-overview" className="grid grid-cols-3 gap-3">
        {[
          { label: 'Workouts', value: rangeLogs.length + rangeExternal.length, color: 'text-accent-ink',    icon: Calendar },
          { label: 'Streak',   value: streak,           color: 'text-orange-400', icon: Flame    },
          { label: 'Best Week',value: bestWeek,      color: 'text-green-400',  icon: Trophy   },
        ].map(({ label, value, color, icon: Icon }) => (
          <div key={label} className="glass rounded-2xl p-4 flex flex-col gap-1">
            <Icon className={`w-4 h-4 ${color} mb-1`} />
            <div className={`text-2xl font-black ${color}`}>{value}</div>
            <div className="text-[11px] text-muted-foreground font-medium">{label}</div>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3">
        {[
          { label: 'Total Minutes',  value: totalMins,  color: 'text-blue-400',   icon: Clock      },
          { label: 'Total Calories', value: totalCals,  color: 'text-orange-400', icon: TrendingUp },
        ].map(({ label, value, color, icon: Icon }) => (
          <div key={label} className="glass rounded-2xl p-4 flex flex-col gap-1">
            <Icon className={`w-4 h-4 ${color} mb-1`} />
            <div className={`text-2xl font-black ${color}`}>{value}</div>
            <div className="text-[11px] text-muted-foreground font-medium">{label}</div>
          </div>
        ))}
      </div>

      <p className="text-[10px] leading-relaxed text-muted-foreground">
        Streak is always live. Workouts, Best Week, minutes and calories follow the selected range.
      </p>

      {!isLoading && !logsError && <MuscleBodyMap logs={rangeLogs} rangeLabel={rangeLabel} />}

      {/* Activity chart */}
      <div data-tour="stats-activity" className="glass rounded-3xl p-5 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <h3 className="font-bold text-sm">Activity</h3>
            <p className="text-[11px] text-muted-foreground">
              Workouts per {activityUnit} · {range === 'all' ? 'last 12 months' : rangeLabel}
            </p>
          </div>
        </div>
        {rangeLogs.length === 0 ? (
          <div className="h-40 flex flex-col items-center justify-center text-muted-foreground text-sm">
            {logsError ? 'Activity unavailable' : range === 'week' ? 'No sessions this week' : range === 'month' ? 'No sessions this month' : 'No sessions in this period'}
            <Link className="pt-3 min-h-11 font-semibold text-accent-ink" to="/workouts">Browse workouts</Link>
          </div>
        ) : (
          <ResponsiveContainer width="100%" height={170}>
            <AreaChart data={dailyData} margin={{ top:8, right:8, left:0, bottom:0 }}>
              <defs>
                <linearGradient id="actGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%"  stopColor="hsl(var(--primary))" stopOpacity={0.35}/>
                  <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0}/>
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false}/>
              <XAxis dataKey="label" tick={{fontSize:9,fill:'hsl(var(--muted-foreground))'}} axisLine={false} tickLine={false}
                interval="preserveStartEnd" minTickGap={28} tickMargin={7}/>
              <YAxis tick={{fontSize:9,fill:'hsl(var(--muted-foreground))'}} axisLine={false} tickLine={false}
                allowDecimals={false} width={24}/>
              <Tooltip content={<CustomTooltip/>} cursor={{ stroke: 'hsl(var(--border))', strokeDasharray: '3 3' }}/>
              <Area type="monotone" dataKey="workouts" stroke="hsl(var(--primary))" strokeWidth={2} fill="url(#actGrad)"
                dot={dailyData.length <= 10 ? { r: 2.5, fill: 'hsl(var(--primary))', strokeWidth: 0 } : false}
                activeDot={{ r: 4, fill: 'hsl(var(--primary))', strokeWidth: 2, stroke: 'hsl(var(--card))' }}/>
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>

      {/* Weekly chart */}
      <div className="glass rounded-3xl p-5 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <h3 className="font-bold text-sm">Weekly Volume</h3>
            <p className="text-[11px] text-muted-foreground">Last 8 calendar weeks</p>
          </div>
          <div className="flex gap-1 bg-secondary/50 rounded-xl p-1">
            {['workouts','calories','minutes'].map(m => (
              <button key={m} onClick={() => setMetric(m)}
                className={`text-[10px] px-2.5 py-1.5 rounded-lg font-semibold capitalize transition-all ${metric===m?'bg-primary text-primary-foreground':'text-muted-foreground hover:text-foreground'}`}>
                {m}
              </button>
            ))}
          </div>
        </div>
        {!hasWeeklyVolume ? (
          <div className="flex h-36 flex-col items-center justify-center gap-1 text-center text-muted-foreground">
            <p className="text-sm">{logsError ? 'Trend unavailable' : 'No sessions in the last 8 weeks'}</p>
            <p className="text-[11px]">Finish a session and your weekly trend starts here.</p>
          </div>
        ) : (
          <ResponsiveContainer width="100%" height={150}>
            <BarChart data={weeklyData} margin={{top:8,right:8,left:0,bottom:0}} barCategoryGap="24%">
              <defs>
                <linearGradient id="weekGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="hsl(var(--primary))" stopOpacity={0.95}/>
                  <stop offset="100%" stopColor="hsl(var(--primary))" stopOpacity={0.55}/>
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false}/>
              <XAxis dataKey="label" tick={{fontSize:9,fill:'hsl(var(--muted-foreground))'}} axisLine={false} tickLine={false}
                interval="preserveStartEnd" minTickGap={18} tickMargin={7}/>
              <YAxis tick={{fontSize:9,fill:'hsl(var(--muted-foreground))'}} axisLine={false} tickLine={false}
                allowDecimals={false} width={32}/>
              <Tooltip content={<CustomTooltip/>} cursor={{ fill: 'hsl(var(--secondary))', opacity: 0.45 }}/>
              <Bar dataKey={metric} fill="url(#weekGrad)" radius={[6,6,0,0]} maxBarSize={40}/>
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>

      {/* Workout type breakdown */}
      {typeEntries.length > 0 && (
        <div className="glass rounded-3xl p-5 space-y-3">
          <h3 className="font-bold text-sm">Workout Types</h3>
          <div className="space-y-2.5">
            {typeEntries.map(([type, count]) => (
              <div key={type} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="capitalize font-medium">{type.replace('_',' ')}</span>
                  <span className="text-muted-foreground">{count} session{count!==1?'s':''}</span>
                </div>
                <div className="h-2 bg-secondary rounded-full overflow-hidden">
                  <motion.div initial={{width:0}} animate={{width:`${(count/maxTypeCount)*100}%`}}
                    transition={{duration:0.8,ease:'easeOut'}} className="h-full rounded-full"
                    style={{backgroundColor:TYPE_COLORS[type]||'#94a3b8'}}/>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Recent workouts */}
      {recentMerged.length > 0 && (
        <div className="glass rounded-3xl p-5 space-y-3">
          <h3 className="font-bold text-sm">Recent Workouts</h3>
          <div className="space-y-2">
            {recentMerged.map(log => {
              const date = log.completedDate instanceof Date ? log.completedDate : (log.completedAt?.toDate ? log.completedAt.toDate() : new Date(log.completedAt||0));
              const muted = log._external && log._status !== 'counted';
              const reasonLabel = log._reason === 'under_10_min' ? 'Under 10 min minimum'
                : log._reason === 'duplicate_native' ? 'Already logged in Uttar'
                : log._reason === 'manual_entry' ? 'Manual entry not counted'
                : log._reason === 'passive_activity' ? 'Passive activity'
                : log._reason === 'low_signal' ? 'Low activity signal'
                : null;
              return (
                <div key={log.id} className={`flex items-center gap-3 py-1 ${muted ? 'opacity-55' : ''}`}>
                  <div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                    style={{backgroundColor:(TYPE_COLORS[log.workout_type]||'#94a3b8')+'25'}}>
                    <Zap className="w-4 h-4" style={{color:TYPE_COLORS[log.workout_type]||'#94a3b8'}}/>
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <p className={`text-sm font-semibold truncate ${muted ? 'text-muted-foreground' : ''}`}>{log.workout_title||'Workout'}</p>
                      {log._external && <span className="shrink-0 rounded-full bg-secondary px-1.5 py-0.5 text-[9px] font-semibold text-muted-foreground">{log._source}</span>}
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      {date.toLocaleDateString('en',{month:'short',day:'numeric'})}
                      {reasonLabel ? ` · ${reasonLabel}` : (log._external ? ' · Imported' : '')}
                    </p>
                  </div>
                  <div className="text-right text-xs shrink-0">
                    <p className="font-semibold">{Math.round((log.duration_seconds||0)/60)} min</p>
                    <p className="text-muted-foreground">{log.calories_burned||0} cal</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Goals */}
      <GoalsCard />

      <Link to="/achievements" className="flex items-center justify-between rounded-2xl bg-primary/10 px-4 py-4 text-sm font-bold text-accent-ink">Achievements · Weekly challenges & records <span aria-hidden="true">→</span></Link>
      <Badges logs={logs} streak={streak} />
    </>
  );

  // Embedded inside Insights: the page owns the heading and outer padding.
  if (embedded) return <section className="space-y-6">{content}</section>;

  return (
    <div className="max-w-2xl mx-auto px-4 pt-7 pb-28 space-y-6">
      <h1 className="text-center text-2xl font-bold">Stats</h1>
      {content}
    </div>
  );
}
