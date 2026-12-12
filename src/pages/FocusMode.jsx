import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Shield, CheckCircle2, AlertTriangle, PhoneCall, Camera, RotateCcw, CameraOff } from 'lucide-react';
import GlassCard from '@/components/shared/GlassCard';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import PoseRepCounter from '@/components/workout/PoseRepCounter';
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
      activityKey,
      targetReps: normalizeFocusReps(saved.targetReps, activityKey),
      // A camera session always needs an explicit tap, even after a reload.
      completed: !!saved.completed,
      completedAt: saved.completedAt || null,
    };
  } catch {
    return {
      activityKey: DEFAULT_FOCUS_ACTIVITY.key,
      targetReps: DEFAULT_FOCUS_ACTIVITY.defaultReps,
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
  const [active, setActive] = useState(false);
  const [repsDone, setRepsDone] = useState(0);
  const repsRef = useRef(0);

  useEffect(() => { writeState(state); }, [state]);

  const activity = getFocusActivity(state.activityKey) || DEFAULT_FOCUS_ACTIVITY;
  const target = state.targetReps;

  // The camera is the counter. Reaching the target completes the check-in in
  // the rep callback, so there is no manual +/- path to inflate reps.
  const handleCameraRep = (delta = 1) => {
    const next = Math.min(target, repsRef.current + delta);
    repsRef.current = next;
    setRepsDone(next);
    if (next >= target) {
      setActive(false);
      setState((current) => ({
        ...current,
        completed: true,
        completedAt: new Date().toISOString(),
      }));
    }
  };

  const resetCount = () => {
    repsRef.current = 0;
    setRepsDone(0);
  };

  const start = () => {
    resetCount();
    setState((current) => ({ ...current, completed: false, completedAt: null }));
    setActive(true);
  };

  const stop = () => {
    setActive(false);
    resetCount();
  };

  const changeActivity = (key) => {
    const next = getFocusActivity(key) || DEFAULT_FOCUS_ACTIVITY;
    setState((current) => ({
      ...current,
      activityKey: next.key,
      targetReps: next.defaultReps,
      completed: false,
      completedAt: null,
    }));
    resetCount();
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5 p-4 pb-8 md:p-8">
      <header className="flex items-start gap-3">
        <Link to="/profile" aria-label="Back to Profile" className="icon-button mt-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl">
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div>
          <h1 className="text-2xl font-black md:text-3xl">Focus Mode</h1>
          <p className="text-sm text-muted-foreground">Camera-counted check-in · no app locking yet</p>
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
          The camera counts your reps on-device and finishes the check-in when you reach the target. Nothing is recorded or uploaded, and the camera stops as soon as you finish or turn it off.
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
            Only movements the camera can count are listed. More will be added as the pose engine learns them.
          </p>
        </div>

        <div className="space-y-2">
          <label htmlFor="focus-reps" className="text-sm font-semibold">Target reps</label>
          <Select value={String(state.targetReps)} onValueChange={(value) => setState((current) => ({ ...current, targetReps: Number(value), completed: false, completedAt: null }))} disabled={active}>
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
          <Button className="h-12 w-full rounded-xl text-sm font-semibold" onClick={start}>
            <Camera className="mr-2 h-4 w-4" /> Start camera check-in
          </Button>
        ) : (
          <div className="space-y-3">
            <div className="rounded-2xl border border-border/60 bg-secondary/30 p-4 text-center">
              <p className="text-xs text-muted-foreground">Camera progress</p>
              <p className="mt-1 text-3xl font-black">{Math.min(repsDone, target)} <span className="text-base font-semibold text-muted-foreground">/ {target} reps</span></p>
              <p className="mt-1 text-xs text-muted-foreground">{activity.label}</p>
            </div>

            <PoseRepCounter
              active={active}
              movement={activity.poseMovement}
              onRep={handleCameraRep}
              onClose={stop}
            />

            <div className="flex gap-2">
              <Button variant="secondary" className="h-11 flex-1 rounded-xl" onClick={resetCount}>
                <RotateCcw className="mr-2 h-4 w-4" /> Restart count
              </Button>
              <Button variant="ghost" className="h-11 flex-1 rounded-xl text-destructive hover:text-destructive" onClick={stop}>
                <CameraOff className="mr-2 h-4 w-4" /> Turn off camera
              </Button>
            </div>
            <p className="text-center text-[10px] text-muted-foreground">
              The check-in completes automatically at {target} reps.
            </p>
          </div>
        )}
      </GlassCard>

      {state.completed && !active && (
        <GlassCard className="flex items-start gap-3">
          <CheckCircle2 className="mt-0.5 h-4 w-4 text-green-500" />
          <div>
            <p className="text-sm font-semibold">Check-in complete</p>
            <p className="text-xs text-muted-foreground">The camera counted {target} {activity.label.toLowerCase()}. This was an in-app check-in only — no apps are locked yet.</p>
          </div>
        </GlassCard>
      )}

      <p className="flex items-start gap-2 text-[10px] leading-relaxed text-muted-foreground">
        <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
        <span><span className="font-semibold">Safety:</span> Focus Mode never blocks emergency calls. If you need to stop, use “Turn off camera” or leave the page. <PhoneCall className="inline h-3 w-3" /> Emergency access stays available.</span>
      </p>
    </div>
  );
}
