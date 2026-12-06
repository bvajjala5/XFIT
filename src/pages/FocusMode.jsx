import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Shield, CheckCircle2, AlertTriangle, PhoneCall } from 'lucide-react';
import GlassCard from '@/components/shared/GlassCard';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  FOCUS_ACTIVITIES,
  FOCUS_REP_OPTIONS,
  DEFAULT_FOCUS_ACTIVITY,
  getFocusActivity,
  normalizeFocusActivity,
  normalizeFocusReps,
} from '@/lib/focusActivities';

const KEY = 'xfit_focus_mode_v1';

function readState() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
    const storedActivity = saved.activityKey ?? saved.activity;
    const byLabel = FOCUS_ACTIVITIES.find(
      (activity) => activity.label.toLowerCase() === String(storedActivity || '').toLowerCase(),
    );
    const activityKey = normalizeFocusActivity(byLabel?.key || storedActivity);
    return {
      active: !!saved.active,
      activityKey,
      targetReps: normalizeFocusReps(saved.targetReps, activityKey),
      startedAt: saved.startedAt || null,
      completed: !!saved.completed,
      completedAt: saved.completedAt || null,
    };
  } catch {
    return {
      active: false,
      activityKey: DEFAULT_FOCUS_ACTIVITY.key,
      targetReps: DEFAULT_FOCUS_ACTIVITY.defaultReps,
      startedAt: null,
      completed: false,
      completedAt: null,
    };
  }
}

function writeState(next) {
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* ignore */ }
}

export default function FocusMode() {
  const [state, setState] = useState(readState);
  const [repsDone, setRepsDone] = useState(0);

  useEffect(() => { writeState(state); }, [state]);

  const active = !!state.active;
  const activity = getFocusActivity(state.activityKey) || DEFAULT_FOCUS_ACTIVITY;
  const target = state.targetReps;

  const start = () => setState({ ...state, active: true, startedAt: new Date().toISOString(), completed: false });
  const stop = () => { setState({ ...state, active: false, completed: false }); setRepsDone(0); };
  const complete = () => {
    setState({ ...state, active: false, completed: true, completedAt: new Date().toISOString() });
    setRepsDone(0);
  };

  const changeActivity = (key) => {
    const next = getFocusActivity(key) || DEFAULT_FOCUS_ACTIVITY;
    setState({ ...state, activityKey: next.key, targetReps: next.defaultReps, completed: false });
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5 p-4 pb-8 md:p-8">
      <header className="flex items-start gap-3">
        <Link to="/profile" aria-label="Back to Profile" className="icon-button mt-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl">
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div>
          <h1 className="text-2xl font-black md:text-3xl">Focus Mode</h1>
          <p className="text-sm text-muted-foreground">Manual check-in only · no app locking yet</p>
        </div>
      </header>

      <GlassCard className="space-y-3">
        <div className="flex items-center gap-2">
          <Shield className="h-4 w-4 text-accent-ink" />
          <h2 className="text-sm font-bold">What this does right now</h2>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          This is an in-app focus check-in. It does <span className="font-semibold text-foreground">not</span> lock other apps on your phone, block notifications, or control system settings. You can turn it off at any time.
        </p>
        <p className="text-xs leading-relaxed text-muted-foreground">
          OS-level app unlocking is planned for a later release after platform permission and safety review. Emergency calling is never blocked.
        </p>
      </GlassCard>

      <GlassCard className="space-y-4">
        <div className="space-y-2">
          <label htmlFor="focus-activity" className="text-sm font-semibold">Movement</label>
          <Select value={state.activityKey} onValueChange={changeActivity} disabled={active}>
            <SelectTrigger id="focus-activity" className="h-11 rounded-xl border-border/60 bg-background">
              <SelectValue placeholder="Choose a movement" />
            </SelectTrigger>
            <SelectContent>
              {FOCUS_ACTIVITIES.map((item) => (
                <SelectItem key={item.key} value={item.key}>{item.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-[10px] leading-relaxed text-muted-foreground">
            Only these movements are eligible. Free text isn&rsquo;t accepted, so a future native build can match the movement you actually did instead of guessing from a name or misspelling.
          </p>
        </div>

        <div className="space-y-2">
          <label htmlFor="focus-reps" className="text-sm font-semibold">Target reps</label>
          <Select value={String(state.targetReps)} onValueChange={(value) => setState({ ...state, targetReps: Number(value), completed: false })} disabled={active}>
            <SelectTrigger id="focus-reps" className="h-11 rounded-xl border-border/60 bg-background">
              <SelectValue placeholder="Choose a rep target" />
            </SelectTrigger>
            <SelectContent>
              {FOCUS_REP_OPTIONS.map((reps) => (
                <SelectItem key={reps} value={String(reps)}>{reps} reps</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {!active ? (
          <Button className="h-12 w-full rounded-xl text-sm font-semibold" onClick={start}>Start focus check-in</Button>
        ) : (
          <div className="space-y-3">
            <div className="rounded-2xl border border-border/60 bg-secondary/30 p-4 text-center">
              <p className="text-xs text-muted-foreground">Progress</p>
              <p className="mt-1 text-3xl font-black">{Math.min(repsDone, target)} <span className="text-base font-semibold text-muted-foreground">/ {target} reps</span></p>
              <p className="mt-1 text-xs text-muted-foreground">{activity.label}</p>
            </div>
            <div className="flex gap-2">
              <Button variant="secondary" className="h-11 flex-1 rounded-xl" onClick={() => setRepsDone((n) => Math.max(0, n - 1))}>-1</Button>
              <Button variant="secondary" className="h-11 flex-1 rounded-xl" onClick={() => setRepsDone((n) => Math.min(target, n + 1))}>+1</Button>
            </div>
            <Button className="h-12 w-full rounded-xl text-sm font-semibold" onClick={complete} disabled={repsDone < target}>
              <CheckCircle2 className="mr-2 h-4 w-4" /> Mark check-in complete
            </Button>
            <Button variant="ghost" className="h-11 w-full rounded-xl text-destructive hover:text-destructive" onClick={stop}>Turn off Focus Mode</Button>
          </div>
        )}
      </GlassCard>

      {state.completed && !active && (
        <GlassCard className="flex items-start gap-3">
          <CheckCircle2 className="mt-0.5 h-4 w-4 text-green-500" />
          <div>
            <p className="text-sm font-semibold">Check-in complete</p>
            <p className="text-xs text-muted-foreground">Nice work. This was a manual in-app check-in only.</p>
          </div>
        </GlassCard>
      )}

      <p className="flex items-start gap-2 text-[10px] leading-relaxed text-muted-foreground">
        <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
        <span><span className="font-semibold">Safety:</span> Focus Mode never blocks emergency calls. If you need to stop, use “Turn off Focus Mode”. <PhoneCall className="inline h-3 w-3" /> Emergency access stays available.</span>
      </p>
    </div>
  );
}
