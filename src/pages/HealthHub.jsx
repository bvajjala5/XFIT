import { useCalorieProfile } from '@/hooks/useCalorieProfile';
import { hydrateProfileGoals, resolveActiveCalorieGoal } from '@/lib/profileGoals'
import { accountStorage, weightUnit } from '@/lib/accountStorage'
import { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { db } from '@/lib/firestore';
import { doc, getDoc, setDoc, collection, addDoc, getDocs, query, orderBy, limit } from 'firebase/firestore/lite';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/lib/AuthContext';
import GlassCard from '@/components/shared/GlassCard';
import MealTracker from '@/components/nutrition/MealTracker';
import ProgressCheckIns from '@/components/health/ProgressCheckIns';
import ReadinessCard from '@/components/health/ReadinessCard';
import DailyCheckIn from '@/components/home/DailyCheckIn';
import { Footprints, Heart, Moon, Flame, Wind, Plus, Activity, Scale, TrendingDown, TrendingUp, Minus, BarChart3, Utensils, Route, Trophy, Camera } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Slider } from '@/components/ui/slider';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { localDateStr, getLocalWeekday } from '@/lib/utils';
import { formatDistance, unitConfig } from '@/lib/distanceUnits';
import { computeXpPreview } from '@/lib/xpPreview';
import { hasHealthConnection, displayWeight, manualHealthPatch } from '@/lib/healthSync';
import { isHealthSyncSupported, isIosHealthSupported } from '@/lib/nativeHealth';
import { connectHealth, readHealthLastSyncMs, syncHealthForUser } from '@/lib/healthSyncRunner';
import { isHealthDeviceConnected } from '@/lib/healthDevice';
import useDailyProgress from '@/hooks/useDailyProgress';
import useWorkoutLogs from '@/hooks/useWorkoutLogs';
import { resumeCard } from '@/lib/workoutTracking';
import { toast } from 'sonner';
import useFocusTrap from '@/hooks/useFocusTrap';
import { hapticImpactLight } from '@/lib/nativeApp';

const today = () => localDateStr();

// ── WEIGHT TRACKER ────────────────────────────────────────────────────────
function WeightTracker({ userId }) {
  const [input, setInput] = useState('');
  const { userData } = useAuth();
  const [selectedUnit, setUnit] = useState(null);
  const unit = selectedUnit ?? weightUnit(userId, userData?.weight_unit);
  const qc = useQueryClient();

  const { data: weightLogs = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['weight-logs', userId],
    queryFn: async () => {
      const snap = await getDocs(
        query(collection(db, 'users', userId, 'weightLogs'), orderBy('date', 'desc'), limit(30))
      );
      return snap.docs.map(d => ({ id: d.id, ...d.data() })).reverse();
    },
    enabled: !!userId,
  });

  async function logWeight() {
    const val = parseFloat(input);
    if (!val || val < 50 || val > 700) { toast.error('Enter a valid weight'); return; }
    try {
      await addDoc(collection(db, 'users', userId, 'weightLogs'), {
        value: val, unit, date: today(),
      });
      qc.invalidateQueries({ queryKey: ['weight-logs', userId] });
      setInput('');
      toast.success('Weight logged!');
    } catch (error) {
      console.error('Could not log weight:', error);
      toast.error("Couldn't log weight — check your connection");
    }
  }

  const weights = weightLogs.map(log => displayWeight(log, unit));
  const chartData = weights.map(l => ({
    date: l.date ? new Date(l.date + 'T12:00:00').toLocaleDateString('en', { month: 'short', day: 'numeric' }) : '',
    weight: l.value,
  }));

  const latest = weights[weights.length - 1];
  const prev = weights[weights.length - 2];
  const diff = latest && prev ? (latest.value - prev.value).toFixed(1) : null;
  const TrendIcon = diff === null ? null : diff > 0 ? TrendingUp : diff < 0 ? TrendingDown : Minus;
  const trendColor = diff === null ? '' : diff > 0 ? 'text-red-400' : diff < 0 ? 'text-green-400' : 'text-muted-foreground';

  return (
    <div className="glass rounded-3xl p-5 space-y-5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Scale className="text-accent-ink w-4 h-4" />
          <h3 className="font-bold text-sm">Body Weight</h3>
        </div>
        {latest && (
          <div className="flex items-center gap-1.5">
            <span className="text-lg font-black">{latest.value}</span>
            <span className="text-xs text-muted-foreground">{latest.unit}</span>
            {TrendIcon && diff !== null && (
              <span className={`flex items-center gap-0.5 text-xs font-semibold ${trendColor}`}>
                <TrendIcon className="w-3.5 h-3.5" />{Math.abs(diff)}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Log input */}
      <div className="flex gap-2">
        <div className="flex-1 flex gap-1">
          <Input
            type="number"
            value={input}
            onChange={e => setInput(e.target.value)}
            placeholder={`Weight in ${unit}`}
            className="rounded-xl bg-secondary/40 border-border/40 h-10 text-sm"
            onKeyDown={e => e.key === 'Enter' && logWeight()}
          />
          <button onClick={() => { const next = unit === 'lbs' ? 'kg' : 'lbs'; setUnit(next); accountStorage(userId).setItem('xfit_weight_unit', next); }}
            className="soft-button h-11 min-w-[44px] px-3 text-xs text-muted-foreground hover:text-foreground shrink-0">
            {unit}
          </button>
        </div>
        <button onClick={logWeight}
          className="inline-flex h-11 shrink-0 items-center justify-center rounded-xl primary-gradient px-4 text-sm font-bold text-primary-foreground shadow-sm transition-all active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50">
          Log
        </button>
      </div>

      {/* Chart */}
      {isLoading && <div className="h-36 animate-pulse bg-secondary/40 rounded-2xl" />}
      {isError && <p role="alert">Couldn’t load weight history. <button className="min-h-11 underline" onClick={() => refetch()}>Try again</button></p>}
      {!isLoading && !isError && chartData.length === 0 && (
        <div className="h-28 flex items-center justify-center text-muted-foreground text-xs">
          Log your first weigh-in to see the trend
        </div>
      )}
      {chartData.length > 0 && (
        <ResponsiveContainer width="100%" height={140}>
          <LineChart data={chartData} margin={{ top: 4, right: 4, left: -28, bottom: 0 }}>
            <defs>
              <linearGradient id="weightGrad" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="hsl(var(--primary))" />
                <stop offset="100%" stopColor="hsl(var(--accent-text))" />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
            <XAxis dataKey="date" tick={{ fontSize: 9, fill: 'hsl(var(--muted-foreground))' }} axisLine={false} tickLine={false} interval="preserveStartEnd" />
            <YAxis tick={{ fontSize: 9, fill: 'hsl(var(--muted-foreground))' }} axisLine={false} tickLine={false} domain={['auto', 'auto']} />
            <Tooltip
              contentStyle={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 12, fontSize: 12 }}
              formatter={v => [`${v} ${unit}`, 'Weight']}
            />
            <Line type="monotone" dataKey="weight" stroke="url(#weightGrad)" strokeWidth={2.5}
              dot={{ r: 4, fill: 'hsl(var(--primary))', strokeWidth: 0 }}
              activeDot={{ r: 6, fill: 'hsl(var(--primary))', strokeWidth: 0 }} />
          </LineChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}

// ── METRIC CARD — bigger ring, better visual ──────────────────────────────
function HealthMetricCard({ metric, onClick }) {
  const { label, icon: Icon, color, colorClass, value, target, format, subtitle, source } = metric;
  const progress = target ? Math.min((value / target) * 100, 100) : 0;
  const size = 44, strokeW = 6, r = (size - strokeW) / 2, circ = 2 * Math.PI * r;

  return (
    <button
      onClick={onClick}
      className="card-hover flex min-h-[132px] h-full w-full flex-col gap-3 rounded-2xl p-3 sm:p-4 text-left glass transition-all hover:border-primary/40 hover:bg-secondary/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
    >
      {/* Top row: label + icon */}
      <div className="flex w-full items-center justify-between">
        <p className="text-[10px] text-muted-foreground uppercase tracking-wider font-semibold">{label}</p>
        <Icon className={`w-4 h-4 ${colorClass}`} />
      </div>

      {/* Middle: ring + value side by side */}
      <div className="flex w-full flex-wrap items-center gap-2">
        {target > 0 && (
          <div className="relative shrink-0" style={{ width: size, height: size }}>
            <svg width={size} height={size} className="-rotate-90">
              <circle cx={size/2} cy={size/2} r={r} fill="none"
                stroke="hsl(var(--secondary))" strokeWidth={strokeW} />
              <circle cx={size/2} cy={size/2} r={r} fill="none"
                stroke={color} strokeWidth={strokeW} strokeLinecap="round"
                strokeDasharray={circ}
                strokeDashoffset={circ - (progress / 100) * circ}
                style={{ transition: 'stroke-dashoffset 1s ease' }} />
            </svg>
            {/* Percentage inside ring */}
            <div className="absolute inset-0 flex items-center justify-center">
              <span className="text-[10px] font-bold" style={{ color }}>{target ? `${Math.round(progress)}%` : '—'}</span>
            </div>
          </div>
        )}

        {/* Value */}
        <div className="min-w-[4rem] flex-1">
          <p className={`text-lg tabular-nums font-black leading-none ${colorClass}`}>{format(value)}</p>
          {subtitle && <p className="text-[10px] text-muted-foreground mt-1 leading-tight">{subtitle}</p>}
          {source && (
            <span className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider ${source === 'health_connect' ? 'bg-green-500/10 text-green-500' : 'bg-secondary/70 text-muted-foreground'}`}>
              {source === 'health_connect' ? 'Synced' : 'Manual'}
            </span>
          )}
          {target > 0 && <p className="text-[11px] text-muted-foreground mt-1">Goal {format(target)}</p>}
        </div>
      </div>
    </button>
  );
}

// ── XP PREVIEW ────────────────────────────────────────────────────────────
// Local arithmetic only. Nothing here is written; 1.3.0's server ledger will
// recompute the same formula before anything is awarded.
function XpPreviewCard({ preview }) {
  const { level, habits } = preview;
  return (
    <GlassCard className="space-y-3">
      <div className="flex items-center gap-2">
        <Trophy className="h-4 w-4 text-accent-ink" />
        <p className="text-sm font-semibold">XP progress</p>
        <span className="ml-auto rounded-full bg-secondary/70 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-muted-foreground">
          Level {level.level}
        </span>
      </div>

      {/* Total XP + level progress */}
      <div className="rounded-xl border border-border/40 bg-secondary/20 p-3 space-y-2">
        <div className="flex items-end justify-between gap-2">
          <div>
            <p className="text-2xl font-black leading-none tabular-nums">{preview.totalXp}</p>
            <p className="mt-1 text-[10px] text-muted-foreground">Total XP</p>
          </div>
          <div className="text-right text-[10px] leading-relaxed text-muted-foreground">
            <p className="font-semibold text-foreground">Level {level.level}</p>
            <p>{level.xpToNext > 0 ? `${level.xpToNext} XP to level ${level.level + 1}` : 'Max level progress'}</p>
          </div>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-secondary" aria-hidden="true">
          <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${Math.round(level.progress * 100)}%` }} />
        </div>
        <p className="text-[10px] text-muted-foreground tabular-nums">
          {level.xpIntoLevel} / {level.xpForLevel} XP in level {level.level}
        </p>
      </div>

      {/* Completed today */}
      <div className="space-y-1.5">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Today&rsquo;s checklist</p>
        <ul className="divide-y divide-border/40 overflow-hidden rounded-xl border border-border/40 bg-secondary/20">
          {habits.items.map((item) => (
            <li key={item.key} className="flex items-center justify-between gap-2 px-3 py-2">
              <span className="flex items-center gap-2 text-[11px] font-semibold">
                <span className={`grid h-4 w-4 place-items-center rounded-full text-[9px] font-bold ${item.completed ? 'bg-primary/15 text-accent-ink' : item.inProgress ? 'bg-amber-500/15 text-amber-500' : 'bg-secondary text-muted-foreground'}`}>
                  {item.completed ? '✓' : item.inProgress ? '…' : ''}
                </span>
                {item.label}
              </span>
              <span className={`text-[10px] font-semibold ${item.completed ? 'text-green-500' : item.inProgress ? 'text-amber-500' : 'text-muted-foreground'}`}>
                {item.completed ? 'Done' : item.inProgress ? 'In progress' : 'Not yet'}
              </span>
            </li>
          ))}
          {preview.sections.map((section) => (
            <li key={section.key} className="flex items-center justify-between gap-2 px-3 py-2">
              <span className="flex items-center gap-2 text-[11px] font-semibold">
                <span className={`grid h-4 w-4 place-items-center rounded-full text-[9px] font-bold ${section.completed ? 'bg-primary/15 text-accent-ink' : 'bg-secondary text-muted-foreground'}`}>
                  {section.completed ? '✓' : ''}
                </span>
                {section.label}
              </span>
              <span className="flex items-center gap-1.5 text-[11px]">
                <span className={`font-bold ${section.xp > 0 ? 'text-green-500' : 'text-muted-foreground'}`}>
                  {section.xp}
                </span>
                <span className="text-[10px] text-muted-foreground">/ {section.cap} XP</span>
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div className="flex items-center justify-between text-[11px]">
        <span className="text-muted-foreground">Health XP today</span>
        <span className="font-bold">{preview.total} / {preview.cap} XP</span>
      </div>
      {preview.completedItems.length > 0 && (
        <p className="text-[10px] leading-relaxed text-muted-foreground">
          Completed today: {preview.completedItems.map((item) => item.label).join(', ')}.
          {habits.complete ? ` Daily habits bonus +${habits.xp} XP.` : habits.activeSession ? ' Workout stays in progress until the current session is finished.' : ''}
        </p>
      )}
      <ul className="space-y-1 rounded-xl border border-border/40 bg-secondary/20 px-3 py-2 text-[10px] text-muted-foreground">
        <li className="font-semibold text-foreground">More ways to earn XP</li>
        {preview.bonuses.map((bonus) => (
          <li key={bonus.key} className="flex items-center justify-between gap-2">
            <span>{bonus.label} <span className="text-muted-foreground/80">({bonus.detail})</span></span>
            <span className="shrink-0 font-bold text-foreground">+{bonus.xp} XP</span>
          </li>
        ))}
      </ul>
      <p className="text-[10px] leading-relaxed text-muted-foreground">
        Only synced health values earn health XP — manual entries never do. Steps earn 1 XP per
        1,000 steps (max 20), so a short walk under 1,000 steps is still 0 XP. Health XP is capped
        at {preview.cap} XP/day; all XP shares a 100 XP daily cap. {preview.note}
      </p>
    </GlassCard>
  );
}

// ── LOG MODAL ─────────────────────────────────────────────────────────────
function HealthLogModal({ initialTab, open, onClose, existing, onSave, saving }) {
  const [form, setForm] = useState(existing || {});
  const contentRef = useRef(null);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const num = k => form[k] ?? '';
  const numberInput = (key, raw) => set(key, raw === '' ? null : Number(raw));
  const [original] = useState(existing || {});
  const edits = Object.fromEntries(Object.entries(form).filter(([key, value]) =>
    value != null && value !== '' && value !== original[key]
  ));
  useFocusTrap(contentRef, open, onClose);
  if (!open) return null;

  // Portal to <body> so this sheet sits above the app nav instead of inside the page's stacking context.
  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/70 pt-[var(--safe-top)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] sm:items-center sm:pt-[max(1rem,var(--safe-top))] sm:pb-[max(1rem,env(safe-area-inset-bottom))]" role="presentation" onClick={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <div ref={contentRef} role="dialog" aria-modal="true" aria-labelledby="health-log-title"
        className="w-full glass rounded-t-3xl focus:outline-none sm:max-w-md sm:rounded-2xl"
        style={{ maxHeight: '90dvh', overflowY: 'auto', paddingBottom: 'env(safe-area-inset-bottom)' }}
        tabIndex={-1}>
        
        {/* Sticky header */}
        <div className="sticky top-0 bg-card border-b border-border/50 px-5 py-4 flex items-center justify-between rounded-t-3xl z-10">
          <h2 id="health-log-title" className="text-lg font-bold">Log Today's Health</h2>
          <button onClick={onClose} aria-label="Close" className="icon-button h-10 w-10 rounded-full text-xl leading-none">×</button>
        </div>

        <div className="p-5 space-y-4">
          <Tabs defaultValue={initialTab}>
            <TabsList className="w-full">
              <TabsTrigger value="activity" className="flex-1 text-xs">Activity</TabsTrigger>
              <TabsTrigger value="heart" className="flex-1 text-xs">Heart</TabsTrigger>
              <TabsTrigger value="sleep" className="flex-1 text-xs">Sleep</TabsTrigger>
            </TabsList>

            <TabsContent value="activity" className="space-y-4 mt-4">
              <div className="grid grid-cols-2 gap-3">
                {[['steps','Steps','8500'],['distance_km','Distance (km)','3.5'],['floors','Floors Climbed','10'],['spo2','SpO2 (%)','98']].map(([k,l,p]) => (
                  <div key={k} className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground">{l}</label>
                    <Input aria-label={l} type="number" value={num(k)} onChange={e => numberInput(k, e.target.value)} placeholder={p}
                      className="bg-secondary/40 border-0 h-12 text-base" />
                  </div>
                ))}
              </div>
            </TabsContent>

            <TabsContent value="heart" className="space-y-4 mt-4">
              <div className="grid grid-cols-2 gap-3">
                {[['heart_rate_current','Current (bpm)','72'],['heart_rate_resting','Resting (bpm)','60'],['heart_rate_max','Max Today (bpm)','150']].map(([k,l,p]) => (
                  <div key={k} className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground">{l}</label>
                    <Input aria-label={l} type="number" value={num(k)} onChange={e => numberInput(k, e.target.value)} placeholder={p}
                      className="bg-secondary/40 border-0 h-12 text-base" />
                  </div>
                ))}
              </div>
            </TabsContent>

            <TabsContent value="sleep" className="space-y-4 mt-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label htmlFor="health-bedtime" className="text-xs font-medium text-muted-foreground">Bedtime</label>
                  <Input id="health-bedtime" type="time" value={form.sleep_bedtime || ''} onChange={e => set('sleep_bedtime', e.target.value)}
                    className="bg-secondary/40 border-0 h-12" />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="health-wake-time" className="text-xs font-medium text-muted-foreground">Wake Time</label>
                  <Input id="health-wake-time" type="time" value={form.sleep_wake_time || ''} onChange={e => {
                    const wake = e.target.value; set('sleep_wake_time', wake);
                    if (form.sleep_bedtime && wake) {
                      const [bH,bM] = form.sleep_bedtime.split(':').map(Number);
                      const [wH,wM] = wake.split(':').map(Number);
                      let diff = (wH*60+wM)-(bH*60+bM);
                      if (diff < 0) diff += 1440;
                      set('sleep_duration_hours', Math.round(diff/6)/10);
                    }
                  }} className="bg-secondary/40 border-0 h-12" />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="health-sleep-duration" className="text-xs font-medium text-muted-foreground">Duration (hrs)</label>
                  <Input id="health-sleep-duration" type="number" step="0.5" value={num('sleep_duration_hours')} onChange={e => numberInput('sleep_duration_hours', e.target.value)}
                    placeholder="7.5" className="bg-secondary/40 border-0 h-12 text-base" />
                </div>
              </div>
              <div className="space-y-2">
                <label className="text-xs font-medium text-muted-foreground">Sleep Quality: {form.sleep_quality || 3}/5</label>
                <Slider min={1} max={5} step={1} value={[form.sleep_quality || 3]} onValueChange={([v]) => set('sleep_quality', v)} />
              </div>
            </TabsContent>
          </Tabs>

          {/* Bigger, more visible buttons */}
          <div className="flex gap-3 pt-2 pb-2">
            <Button variant="secondary" size="lg" className="flex-1 rounded-2xl h-14 text-base font-semibold" onClick={onClose}>
              Cancel
            </Button>
            <Button size="lg" className="flex-1 rounded-2xl h-14 text-base font-bold" onClick={() => onSave(edits)} disabled={saving || !Object.keys(edits).length}>
              {saving ? 'Saving...' : 'Save'}
            </Button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

// ── MAIN PAGE ─────────────────────────────────────────────────────────────
const HEALTH_TABS = ['overview', 'weight', 'nutrition', 'progress'];

export default function HealthHub({ embedded = false } = {}) {
  const { user, userData, updateUserData } = useAuth();
  const calorieProfile = useCalorieProfile(userData);
  const goals = hydrateProfileGoals(userData?.goals);
  // Same profile-derived active-calorie goal Home shows, so the two screens
  // cannot disagree about today's target.
  const activeCalorieTarget = resolveActiveCalorieGoal(userData?.goals, calorieProfile);
  const [searchParams, setSearchParams] = useSearchParams();
  const [logTab, setLogTab] = useState(null);
  const [checkinOpen, setCheckinOpen] = useState(false);
  const [connecting, setConnecting] = useState(false);
  // Health Connect grants live on this device; the account flag alone is not
  // proof that a phone can read anything (it may have connected elsewhere).
  // A local override holds the result of a connect/sync on this screen.
  const [deviceOverride, setDeviceOverride] = useState({ uid: null, connected: null });
  const deviceConnected = deviceOverride.uid === user?.uid && deviceOverride.connected != null
    ? deviceOverride.connected
    : isHealthDeviceConnected(user?.uid);
  const setDeviceConnected = (connected) => setDeviceOverride({ uid: user?.uid, connected });
  const tabFromUrl = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState(
    HEALTH_TABS.includes(tabFromUrl) ? tabFromUrl : 'overview'
  );
  const queryClient = useQueryClient();

  // Let any active show-around step aside while the check-in sheet is open.
  useEffect(() => {
    if (!checkinOpen) return undefined;
    window.dispatchEvent(new CustomEvent('xfit-checkin-opened', { detail: { origin: 'health' } }));
    return () => window.dispatchEvent(new CustomEvent('xfit-checkin-done', { detail: { origin: 'health' } }));
  }, [checkinOpen]);

  // Deep links such as /insights?tab=weight from Uttar AI (or a shared URL).
  const [prevParams, setPrevParams] = useState(searchParams);
  if (searchParams !== prevParams) {
    setPrevParams(searchParams);
    const next = searchParams.get('tab');
    setActiveTab(HEALTH_TABS.includes(next) ? next : 'overview');
  }

  const selectTab = (key) => {
    void hapticImpactLight();
    setActiveTab(key);
    // Keep the URL reload-safe without adding history entries for every tap,
    // and preserve the parent Insights view while switching Health sections.
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      if (key === 'overview') next.delete('tab');
      else next.set('tab', key);
      return next;
    }, { replace: true });
  };

  const logDate = today();
  const { data: todayLog = {}, isLoading, isError, refetch } = useQuery({
    queryKey: ['health-log-today', user?.uid, logDate],
    queryFn: async () => {
      if (!user) return {};
      const snap = await getDoc(doc(db, 'users', user.uid, 'healthLogs', logDate));
      return snap.exists() ? snap.data() : {};
    },
    enabled: !!user
  });

  const saveMutation = useMutation({
    mutationFn: async (data) => {
      if (!user) return;
      // Merge only edited fields. Copying a stale prefilled log can undo a sync.
      const payload = manualHealthPatch(data, logDate);
      if (payload) await setDoc(doc(db, 'users', user.uid, 'healthLogs', logDate), payload, { merge: true });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['health-log-today', user?.uid] });
      queryClient.invalidateQueries({ queryKey: ['goal-context', user?.uid] });
      setLogTab(null);
      toast.success('Health data saved!');
    },
    onError: () => toast.error('Could not save health data. Check your connection and try again.')
  });

  const { data: daily } = useDailyProgress(user?.uid);
  const { logs } = useWorkoutLogs();
  const { data: todaySchedule = null } = useQuery({
    queryKey: ['schedule-day', user?.uid, getLocalWeekday()],
    queryFn: async () => {
      if (!user) return null;
      const snap = await getDoc(doc(db, 'users', user.uid, 'schedule', getLocalWeekday()));
      return snap.exists() ? { id: snap.id, ...snap.data() } : null;
    },
    enabled: !!user,
    staleTime: 60_000,
  });
  const activeSessionInProgress = Boolean(user?.uid && resumeCard(user.uid));
  const todayLogged = logs.some((l) => localDateStr(l.completedDate) === logDate);
  const restToday = todaySchedule?.workout_id !== 'locked-in' && todaySchedule?.is_rest_day === true;
  const workoutCompleteToday = !activeSessionInProgress && (todayLogged || restToday);

  const storeName = isIosHealthSupported() ? 'Apple Health' : 'Health Connect';
  const [syncing, setSyncing] = useState(false);

  const invalidateHealthQueries = () => {
    if (!user?.uid) return;
    queryClient.invalidateQueries({ queryKey: ['health-log-today', user.uid] });
    queryClient.invalidateQueries({ queryKey: ['goal-context', user.uid] });
  };

  const connectNow = async () => {
    if (!user || connecting) return;
    setConnecting(true);
    try {
      const result = await connectHealth({
        uid: user.uid,
        userData,
        updateUser: updateUserData,
      });
      if (result.ok) {
        setDeviceConnected(true);
        invalidateHealthQueries();
        if (result.sync?.status === 'written') {
          toast.success(storeName + ' connected and synced');
        } else {
          toast(storeName + ' connected', { description: 'No readings synced yet. Check metric access in ' + storeName + ' and refresh Insights.' });
        }
      } else if (result.reason === 'denied') {
        toast('No access granted', {
          description: 'You can allow individual metrics in ' + storeName + ' settings.',
        });
      } else if (result.reason === 'unavailable' || result.reason === 'unsupported') {
        toast.error(storeName + ' is not available', {
          description: isIosHealthSupported() ? 'Check access in Apple Health and try again.' : 'Install Health Connect from the Play Store, then try again.',
        });
      } else {
        toast.error('Could not connect ' + storeName);
      }
    } catch (error) {
      console.error('Health connect failed:', error);
      toast.error('Could not connect ' + storeName);
    } finally {
      setConnecting(false);
    }
  };

  const syncNow = async () => {
    if (!user || syncing) return;
    setSyncing(true);
    try {
      const result = await syncHealthForUser({
        uid: user.uid,
        existingLog: todayLog,
        reason: 'manual',
        updateUser: updateUserData,
      });
      invalidateHealthQueries();
      if (result.status === 'written') toast.success('Health data synced');
      else if (result.status === 'empty') toast('Nothing new to sync');
      else if (result.status === 'unavailable') toast.error(storeName + ' is not available');
      else toast.error('Sync skipped');
    } catch (error) {
      console.error('Health sync failed:', error);
      toast.error('Could not sync health data');
    } finally {
      setSyncing(false);
    }
  };

  // Health-synced values carry a `sources` entry per field; manual entries do
  // not. Older builds wrote steps_source on the document itself.
  const sources = todayLog.sources || {};
  const sourceFor = (field) =>
    sources[field] ?? (field === 'steps' ? todayLog.steps_source : undefined);

  // Distance moved from miles to km with the 1.2.0 health sync; keep reading
  // the old field so historic manual entries still show up.
  const distanceKm =
    todayLog.distance_km ??
    (todayLog.distance_miles ? todayLog.distance_miles * 1.609344 : 0);

  const distanceUnit = userData?.distance_unit || 'miles';
  const metrics = [
    { key:'steps',   label:'Steps',        icon:Footprints, color:'hsl(211,100%,52%)', colorClass:'text-blue-400',   value:todayLog.steps||0,                                       target:goals.daily_steps.current, format:v=>v?.toLocaleString()||'0', source:sourceFor('steps') },
    { key:'heart',   label:'Heart Rate',   icon:Heart,      color:'hsl(0,84%,60%)',    colorClass:'text-red-400',    value:todayLog.heart_rate_current||todayLog.heart_rate_resting||0, format:v=>v?`${v} bpm`:'—', subtitle:todayLog.heart_rate_resting?`Resting: ${todayLog.heart_rate_resting} bpm`:null, source:sourceFor(todayLog.heart_rate_current ? 'heart_rate_current' : 'heart_rate_resting') },
    { key:'sleep',   label:'Sleep',        icon:Moon,       color:'hsl(270,65%,60%)',  colorClass:'text-purple-400', value:todayLog.sleep_duration_hours||0,                         target:goals.sleep_hours.current,     format:v=>v?`${v}h`:'—', subtitle:todayLog.sleep_quality?`Quality: ${todayLog.sleep_quality}/5 ★\uFE0E`:null, source:sourceFor('sleep_duration_hours') },
    { key:'distance',label:'Distance',     icon:Route,      color:'hsl(150,60%,45%)',  colorClass:'text-emerald-400', value:distanceKm,                                              format:v=>v?`${formatDistance(v * 1000, distanceUnit)} ${unitConfig(distanceUnit).short.toLowerCase()}`:'—', source:sourceFor('distance_km') },
    { key:'calories',label:'Cal Burned',   icon:Flame,      color:'hsl(35,100%,55%)',  colorClass:'text-orange-400', value:todayLog.calories_burned||0,                              target:activeCalorieTarget, format:v=>v?.toLocaleString()||'0', source:sourceFor('calories_burned') },
    { key:'spo2',    label:'Blood Oxygen', icon:Wind,       color:'hsl(175,70%,45%)',  colorClass:'text-teal-400',   value:todayLog.spo2||0,                                         format:v=>v?`${v}%`:'—', source:sourceFor('spo2') },
  ];

  const xpPreview = computeXpPreview({
    log: todayLog,
    sleepGoalHours: goals.sleep_hours.current,
    xpTotal: userData?.xpTotal || 0,
    habits: {
      checkin: !!daily?.checkinToday,
      workout: workoutCompleteToday,
      meal: !!daily?.mealLogged,
      activeSession: activeSessionInProgress,
    },
  });

  // Match the Profile card exactly: this device must be connectable *and*
  // the account must still be connected. The marker alone survives a
  // disconnect made on another device, which would otherwise leave the
  // Hub showing "Sync" for an account that is no longer connected.
  const accountHealthConnected = hasHealthConnection(userData);
  const healthConnected = Boolean(deviceConnected && accountHealthConnected);
  const lastSyncMs = readHealthLastSyncMs(user?.uid);
  const lastSyncLabel = lastSyncMs
    ? `Last synced ${new Date(lastSyncMs).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
    : 'Auto-syncs when you open the app';

  const healthTabs = [
    { key: 'overview', label: 'Overview', blurb: 'Daily metrics', Icon: BarChart3 },
    { key: 'weight', label: 'Weight', blurb: 'Body trend', Icon: Scale },
    { key: 'nutrition', label: 'Nutrition', blurb: 'Food log', Icon: Utensils },
    { key: 'progress', label: 'Progress', blurb: 'Private check-ins', Icon: Camera },
  ];

  const tabSwitcher = (
    <div data-tour="health-tabs" role="tablist" aria-label="Health sections" className="grid grid-cols-4 gap-1 rounded-2xl border border-border/60 bg-secondary/40 p-1">
      {healthTabs.map(({ key, label, blurb, Icon }) => {
        const active = activeTab === key;
        return (
          <button key={key} id={`health-tab-${key}`} data-tour-tab={key} type="button" role="tab" aria-selected={active} aria-controls="health-panel"
            onClick={() => selectTab(key)}
            className={`relative flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-center transition-colors hover:bg-secondary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 ${active ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'}`}>
            {active && <span aria-hidden="true" className="absolute inset-0 rounded-xl bg-card shadow-sm ring-1 ring-border/60" />}
            <span className={`relative z-10 flex h-7 w-7 items-center justify-center rounded-lg transition-colors ${active ? 'bg-primary/15 text-accent-ink' : 'bg-secondary/70 text-muted-foreground'}`}>
              <Icon className="h-3.5 w-3.5" />
            </span>
            <span className="relative z-10 block max-w-full truncate text-[11px] font-bold leading-tight">{label}</span>
            <span className="relative z-10 hidden text-[9px] leading-tight text-muted-foreground sm:block">{blurb}</span>
          </button>
        );
      })}
    </div>
  );

  const overview = activeTab === 'overview' && (
    <>
      <ReadinessCard userId={user?.uid} onCheckin={() => setCheckinOpen(true)} />
      {isError && <p role="alert">Could not load health metrics. <button className="min-h-[44px] underline" onClick={() => refetch()}>Try again</button></p>}
      {!isError && !isLoading && !Object.keys(todayLog).length && <p className="text-sm text-muted-foreground">No health readings today. Add a reading manually or sync from the mobile app.</p>}
      {!isError && <div data-tour="metrics" className="grid grid-cols-2 md:grid-cols-3 gap-3">
        {isLoading
          ? Array(6).fill(0).map((_,i) => <Skeleton key={i} className="h-36 rounded-2xl"/>)
          : metrics.map((m) => (
            <div key={m.key}>
              <HealthMetricCard metric={m} onClick={() => setLogTab(['heart', 'sleep'].includes(m.key) ? m.key : 'activity')} />
            </div>
          ))
        }
      </div>}
      {!isError && !isLoading && <XpPreviewCard preview={xpPreview} />}
      {isHealthSyncSupported() && (
        <GlassCard data-tour="sync-card" className="space-y-3 py-3">
          <div className="flex items-center gap-3">
            <Activity className="text-accent-ink h-4 w-4 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold">
                {healthConnected ? 'Health auto-sync' : 'Connect health sync'}
              </p>
              <p className="mt-0.5 text-[10px] leading-snug text-muted-foreground">
                {healthConnected
                  ? `Read-only access. Permitted metrics sync to your account — ${lastSyncLabel.toLowerCase()}.`
                  : 'Access is granted per device. Allow health access on this phone and your metrics sync automatically from then on.'}
              </p>
            </div>
            {!healthConnected ? (
              <Button
                type="button"
                size="sm"
                onClick={connectNow}
                disabled={connecting}
                className="h-9 shrink-0 gap-1.5 rounded-xl px-3 text-xs"
              >
                {connecting ? 'Connecting…' : 'Connect'}
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={syncNow}
                disabled={syncing}
                className="h-9 shrink-0 gap-1.5 rounded-xl px-3 text-xs"
              >
                {syncing ? 'Syncing…' : 'Sync now'}
              </Button>
            )}
          </div>
          {healthConnected && (
            <p className="text-[10px] leading-relaxed text-muted-foreground">
              Connected health steps replace manual step entries when you sync. To manage access, use Profile &gt; Health data.
            </p>
          )}
        </GlassCard>
      )}
    </>
  );

  const sections = (
    <div id="health-panel" role="tabpanel" aria-labelledby={`health-tab-${activeTab}`} className="space-y-5">
      {overview}
      {activeTab === 'weight' && <WeightTracker userId={user?.uid} />}
      {activeTab === 'nutrition' && <div data-tour="nutrition-tab"><MealTracker userId={user?.uid} /></div>}
      {activeTab === 'progress' && <div data-tour="progress-tab"><ProgressCheckIns userId={user?.uid} /></div>}
    </div>
  );

  const logModal = logTab && (
    <HealthLogModal
      open
      initialTab={logTab}
      onClose={() => setLogTab(null)}
      existing={todayLog}
      onSave={data => saveMutation.mutate(data)}
      saving={saveMutation.isPending}
    />
  );

  const checkinModal = (
    <DailyCheckIn
      userId={user?.uid}
      open={checkinOpen}
      onDismiss={() => setCheckinOpen(false)}
      onComplete={() => {
        queryClient.invalidateQueries({ queryKey: ['checkin-readiness', user?.uid] });
      }}
    />
  );

  // Embedded inside the Insights page: no page heading or outer padding, and a
  // compact Log action beside the Health section tabs.
  if (embedded) {
    return (
      <section className="space-y-5">
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">{tabSwitcher}</div>
          {activeTab === 'overview' && (
            <Button onClick={() => setLogTab('activity')} size="sm" aria-label="Log health data" className="h-10 shrink-0 gap-1.5 rounded-xl px-3">
              <Plus className="w-4 h-4" /> <span className="hidden sm:inline">Log</span>
            </Button>
          )}
        </div>
        {sections}
        {logModal}
        {checkinModal}
      </section>
    );
  }

  return (
    <div className="p-4 md:p-8 max-w-4xl mx-auto space-y-6 pb-24">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold">Health Hub</h1>
          <p className="text-muted-foreground text-sm mt-0.5">Today's overview</p>
        </div>
        {activeTab === 'overview' && (
          <Button onClick={() => setLogTab('activity')} size="lg" className="rounded-xl gap-2 h-11">
            <Plus className="w-4 h-4" /> Log Stats
          </Button>
        )}
      </div>

      {tabSwitcher}
      {sections}
      {logModal}
      {checkinModal}
    </div>
  );
}
