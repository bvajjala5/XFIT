import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Shield, CheckCircle2, AlertTriangle, PhoneCall, Camera, RotateCcw, CameraOff, Search } from 'lucide-react';
import { toast } from 'sonner';
import {
  isFocusGuardSupported,
  getFocusGuardStatus,
  openUsageAccessSettings,
  openOverlaySettings,
  listLaunchableApps,
  startFocusLock,
  stopFocusLock,
  completeFocusSession,
} from '@/lib/focusGuard';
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
const LOCKED_APPS_KEY = 'xfit_focus_locked_apps_v1';
const FOCUS_UNLOCK_WINDOW_MINUTES = 60;

async function fetchGuardStatus() {
  const status = await getFocusGuardStatus();
  const usageGranted = !!status.usageAccessGranted;
  const overlayGranted = !!status.overlayAccessGranted;
  if (!usageGranted) return { usageGranted: false, overlayGranted, apps: [] };
  const listed = await listLaunchableApps();
  return { usageGranted: true, overlayGranted, apps: listed.ok ? (listed.apps || []) : [] };
}

function readLockedApps() {
  try {
    const parsed = JSON.parse(localStorage.getItem(LOCKED_APPS_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.filter((pkg) => typeof pkg === 'string') : [];
  } catch {
    return [];
  }
}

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
  const [guardSupported] = useState(() => isFocusGuardSupported());
  const [usageGranted, setUsageGranted] = useState(false);
  const [overlayGranted, setOverlayGranted] = useState(false);
  const [launchableApps, setLaunchableApps] = useState([]);
  const [selectedApps, setSelectedApps] = useState(readLockedApps);
  const [appSearch, setAppSearch] = useState('');
  const [lockWasArmed, setLockWasArmed] = useState(false);
  const lockArmedRef = useRef(false);

  useEffect(() => { writeState(state); }, [state]);

  useEffect(() => {
    try { localStorage.setItem(LOCKED_APPS_KEY, JSON.stringify(selectedApps)); } catch { /* ignore */ }
  }, [selectedApps]);

  useEffect(() => {
    if (!guardSupported) return undefined;
    let cancelled = false;
    fetchGuardStatus().then(({ usageGranted: usage, overlayGranted: overlay, apps }) => {
      if (cancelled) return;
      setUsageGranted(usage);
      setOverlayGranted(overlay);
      if (usage) setLaunchableApps(apps);
    });
    return () => { cancelled = true; };
  }, [guardSupported]);
  const lockingAvailable = guardSupported && usageGranted && overlayGranted;
  const filteredApps = launchableApps.filter((app) => {
    const query = appSearch.trim().toLowerCase();
    if (!query) return true;
    return app.label.toLowerCase().includes(query) || app.packageName.toLowerCase().includes(query);
  });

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
      if (lockArmedRef.current) {
        void completeFocusSession({ unlockWindowMinutes: FOCUS_UNLOCK_WINDOW_MINUTES });
      }
    }
  };

  const resetCount = () => {
    repsRef.current = 0;
    setRepsDone(0);
  };

  const start = async () => {
    resetCount();
    setState((current) => ({ ...current, completed: false, completedAt: null }));
    if (guardSupported && usageGranted && overlayGranted && selectedApps.length > 0) {
      const armed = await startFocusLock({
        packages: selectedApps,
        label: `${target} ${activity.label.toLowerCase()}`,
        unlockWindowMinutes: FOCUS_UNLOCK_WINDOW_MINUTES,
      });
      lockArmedRef.current = armed.started === true;
      setLockWasArmed(lockArmedRef.current);
      if (!lockArmedRef.current) {
        toast.error('App locking could not start — the check-in will run without it.');
      }
    } else {
      lockArmedRef.current = false;
      setLockWasArmed(false);
    }
    setActive(true);
  };

  const stop = () => {
    setActive(false);
    resetCount();
    if (lockArmedRef.current) {
      lockArmedRef.current = false;
      setLockWasArmed(false);
      void stopFocusLock();
    }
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
          <p className="text-sm text-muted-foreground">
            {lockingAvailable
              ? 'Camera-counted check-in · locks chosen apps while active'
              : 'Camera-counted check-in · no app locking yet'}
          </p>
        </div>
      </header>

      <GlassCard className="space-y-3">
        <div className="flex items-center gap-2">
          <Shield className="h-4 w-4 text-accent-ink" />
          <h2 className="text-sm font-bold">What this does right now</h2>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {lockingAvailable ? (
            <>While a check-in is active, Focus Mode locks the apps you choose below. Completing your reps unlocks them for {FOCUS_UNLOCK_WINDOW_MINUTES} minutes. Emergency calling is never blocked, and you can turn it off at any time.</>
          ) : (
            <>This is an in-app focus check-in. It does <span className="font-semibold text-foreground">not</span> lock other apps on your phone, block notifications, or control system settings. You can turn it off at any time.</>
          )}
        </p>
        <p className="text-xs leading-relaxed text-muted-foreground">
          The camera counts your reps on-device and finishes the check-in when you reach the target. Nothing is recorded or uploaded, and the camera stops as soon as you finish or turn it off.
        </p>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {lockingAvailable
            ? 'Notifications can still arrive — Focus Mode gates opening chosen apps, it does not silence your phone. Emergency calling is never blocked.'
            : 'OS-level app unlocking is planned for a later release after platform permission and safety review. Emergency calling is never blocked.'}
        </p>
      </GlassCard>

      {guardSupported && (
        <GlassCard className="space-y-3">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-accent-ink" />
            <h2 className="text-sm font-bold">App locking (Android)</h2>
          </div>
          {!usageGranted ? (
            <>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Focus Mode needs Android Usage Access to see which app is in front. It is used only on this device to gate your chosen apps during a check-in — your app list is never uploaded.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button className="h-11 rounded-xl px-4 text-sm font-semibold" onClick={() => { void openUsageAccessSettings(); }}>
                  Allow usage access
                </Button>
                <Button variant="secondary" className="h-11 rounded-xl px-4 text-sm" onClick={async () => {
                  const { usageGranted: usage, overlayGranted: overlay, apps } = await fetchGuardStatus();
                  setUsageGranted(usage);
                  setOverlayGranted(overlay);
                  if (usage) setLaunchableApps(apps);
                }}>
                  I&apos;ve allowed it — recheck
                </Button>
              </div>
            </>
          ) : !overlayGranted ? (
            <>
              <p className="text-xs leading-relaxed text-muted-foreground">
                One more Android permission: <span className="font-semibold text-foreground">Display over other apps</span>. Android 10+ blocks apps from opening a screen over another app, so the lock is drawn as an overlay instead. It is used only while a check-in is active, over the apps you choose, and you can revoke it in Settings at any time.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button className="h-11 rounded-xl px-4 text-sm font-semibold" onClick={() => { void openOverlaySettings(); }}>
                  Allow display over apps
                </Button>
                <Button variant="secondary" className="h-11 rounded-xl px-4 text-sm" onClick={async () => {
                  const { usageGranted: usage, overlayGranted: overlay, apps } = await fetchGuardStatus();
                  setUsageGranted(usage);
                  setOverlayGranted(overlay);
                  if (usage) setLaunchableApps(apps);
                }}>
                  I&apos;ve allowed it — recheck
                </Button>
              </div>
            </>
          ) : (
            <>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Choose apps to lock while your check-in is running. They unlock for {FOCUS_UNLOCK_WINDOW_MINUTES} minutes when you finish.
              </p>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  value={appSearch}
                  onChange={(e) => setAppSearch(e.target.value)}
                  placeholder="Search apps"
                  aria-label="Search apps to lock"
                  className="h-11 w-full rounded-xl border border-border/60 bg-secondary/40 pl-9 pr-3 text-sm outline-none focus:border-primary/60"
                />
              </div>
              <div className="max-h-64 space-y-1 overflow-y-auto">
                {filteredApps.length === 0 ? (
                  <p className="py-4 text-center text-xs text-muted-foreground">No apps match your search.</p>
                ) : filteredApps.map((app) => (
                  <div key={app.packageName} className="flex min-h-[44px] items-center gap-3 rounded-xl px-2 py-2 hover:bg-secondary/40">
                    <input
                      type="checkbox"
                      aria-label={app.label}
                      checked={selectedApps.includes(app.packageName)}
                      onChange={(e) => {
                        const pkg = app.packageName;
                        setSelectedApps((current) => (e.target.checked
                          ? [...new Set([...current, pkg])]
                          : current.filter((p) => p !== pkg)));
                      }}
                      className="h-5 w-5 shrink-0 accent-primary"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{app.label}</span>
                      <span className="block truncate text-[10px] text-muted-foreground">{app.packageName}</span>
                    </span>
                  </div>
                ))}
              </div>
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                {selectedApps.length} selected. Phone/emergency calls, the home screen, Settings and Uttar Fitness itself are never locked. Your selection stays on this device.
              </p>
            </>
          )}
        </GlassCard>
      )}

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
            <p className="text-xs text-muted-foreground">
              The camera counted {target} {activity.label.toLowerCase()}.
              {lockWasArmed
                ? ` Your locked apps are unlocked for the next ${FOCUS_UNLOCK_WINDOW_MINUTES} minutes.`
                : ' This was an in-app check-in only — no apps are locked yet.'}
            </p>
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
