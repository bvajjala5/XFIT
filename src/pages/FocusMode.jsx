import useScreenAwake from '@/hooks/useScreenAwake'
import BackButton from '@/components/shared/BackButton'
import { useAuth } from '@/lib/AuthContext'
import { accountStorage } from '@/lib/accountStorage'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  FOCUS_UNLOCK_WINDOW_OPTIONS,
  readFocusUnlockMinutes,
  saveFocusUnlockMinutes,
} from '@/lib/focusGuard';
import GlassCard from '@/components/shared/GlassCard';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import PoseRepCounter from '@/components/workout/PoseRepCounter';
import {
  eligibleFocusApps, eligibleFocusSelection, selectVisibleApps,
  FOCUS_ACTIVITIES,
  FOCUS_REP_OPTIONS,
  DEFAULT_FOCUS_ACTIVITY,
  getFocusActivity,
  normalizeFocusActivity,
  normalizeFocusReps,
} from '@/lib/focusActivities';

const KEY = 'xfit_focus_mode_v1';
const LOCKED_APPS_KEY = 'xfit_focus_locked_apps_v1';
async function fetchGuardStatus() {
  const status = await getFocusGuardStatus();
  const usageGranted = !!status.usageAccessGranted;
  const overlayGranted = !!status.overlayAccessGranted;
  const locking = !!status.locking;
  if (!usageGranted) return { usageGranted: false, overlayGranted, locking, apps: [] };
  const listed = await listLaunchableApps();
  return { usageGranted: true, overlayGranted, locking, apps: listed.ok ? eligibleFocusApps(listed.apps || []) : [] };
}

function readLockedApps() {
  try {
    const parsed = JSON.parse(localStorage.getItem(LOCKED_APPS_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.filter((pkg) => typeof pkg === 'string') : [];
  } catch {
    return [];
  }
}

function readState(uid) {
  try {
    const saved = JSON.parse(accountStorage(uid).getItem(KEY) || '{}');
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
      // Whether that completed session actually locked apps. Persisted so a
      // reload cannot turn a real unlock into the old "in-app only" message.
      lockedSession: !!saved.lockedSession,
    };
  } catch {
    return {
      activityKey: DEFAULT_FOCUS_ACTIVITY.key,
      targetReps: DEFAULT_FOCUS_ACTIVITY.defaultReps,
      completed: false,
      completedAt: null,
      lockedSession: false,
    };
  }
}

function formatCountdown(ms) {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

function writeState(next, uid) {
  try { accountStorage(uid).setItem(KEY, JSON.stringify(next)); } catch { /* ignore */ }
}

export default function FocusMode() {
  const uid = useAuth().user?.uid;
  const [state, setState] = useState(() => readState(uid));
  const [unlockWindowMinutes, setUnlockWindowMinutes] = useState(readFocusUnlockMinutes);
  const [active, setActive] = useState(false);
  useScreenAwake(active);
  const [repsDone, setRepsDone] = useState(0);
  const [counterReset, setCounterReset] = useState(0);
  const repsRef = useRef(0);
  const [guardSupported] = useState(() => isFocusGuardSupported());
  const [usageGranted, setUsageGranted] = useState(false);
  const [overlayGranted, setOverlayGranted] = useState(false);
  const [launchableApps, setLaunchableApps] = useState([]);
  const [savedApps, setSelectedApps] = useState(readLockedApps);
  const selectedApps = useMemo(() => eligibleFocusSelection(savedApps, launchableApps), [savedApps, launchableApps]);
  const [appSearch, setAppSearch] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [nativeLocking, setNativeLocking] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [completedUnlocked, setCompletedUnlocked] = useState(
    () => !!(state.completed && state.lockedSession),
  );
  const [nowTick, setNowTick] = useState(() => Date.now());
  const lockArmedRef = useRef(false);
  const nativeLockingRef = useRef(false);

  useEffect(() => { writeState(state, uid); }, [state, uid]);

  // Live countdown for the post-check-in unlock window, so the user can see
  // exactly how long is left before the chosen apps lock again.
  useEffect(() => {
    if (!state.completed || active) return undefined;
    const timer = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [state.completed, active]);

  useEffect(() => {
    try { localStorage.setItem(LOCKED_APPS_KEY, JSON.stringify(savedApps)); } catch { /* ignore */ }
  }, [savedApps]);

  useEffect(() => {
    if (!guardSupported) return undefined;
    let cancelled = false;
    fetchGuardStatus().then(({ usageGranted: usage, overlayGranted: overlay, locking, apps }) => {
      if (cancelled) return;
      setUsageGranted(usage);
      setOverlayGranted(overlay);
      setNativeLocking(locking);
      nativeLockingRef.current = locking;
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
  const selectedLabels = selectedApps.map(
    (pkg) => launchableApps.find((app) => app.packageName === pkg)?.label || pkg.split('.').pop(),
  );

  const activity = getFocusActivity(state.activityKey) || DEFAULT_FOCUS_ACTIVITY;
  const target = state.targetReps;
  const unlockUntil = state.completedAt
    ? Date.parse(state.completedAt) + unlockWindowMinutes * 60_000
    : 0;
  const unlockRemainingMs = unlockUntil ? Math.max(0, unlockUntil - nowTick) : 0;
  const reLockAt = unlockUntil
    ? new Date(unlockUntil).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    : '';
  const lockedSession = state.lockedSession || completedUnlocked;

  // Locking arms itself as soon as apps are chosen (and permissions are
  // granted) — the camera Start button only opens the check-in. The
  // signature latch stops the effect re-arming after a manual stop or a
  // completed check-in (which carries a 60-minute unlock window), and
  // clearing the selection disarms.
  const autoArmSigRef = useRef('');
  const armLock = useCallback(async () => {
    if (!guardSupported || !usageGranted || !overlayGranted || selectedApps.length === 0) {
      lockArmedRef.current = false;
      return false;
    }
    const armed = await startFocusLock({
      packages: selectedApps,
      label: `${target} ${activity.label.toLowerCase()}`,
      unlockWindowMinutes: unlockWindowMinutes,
    });
    lockArmedRef.current = armed.started === true;
    if (lockArmedRef.current) {
      nativeLockingRef.current = true;
      setNativeLocking(true);
    } else {
      toast.error('App locking could not start — the check-in will run without it.');
    }
    return lockArmedRef.current;
  }, [guardSupported, usageGranted, overlayGranted, selectedApps, target, activity, unlockWindowMinutes]);

  useEffect(() => {
    if (!lockingAvailable || active) return;
    const sig = selectedApps.join(',');
    if (selectedApps.length === 0) {
      if (nativeLockingRef.current) {
        void stopFocusLock().then(result => {
          if (!result.ok) {
            toast.error('Could not confirm that app locking stopped. Check app locking and try again.');
          } else if (autoArmSigRef.current === '') {
            nativeLockingRef.current = false;
            lockArmedRef.current = false;
            setNativeLocking(false);
          }
        });
      }
      autoArmSigRef.current = sig;
      return;
    }
    if (autoArmSigRef.current === sig) return;
    autoArmSigRef.current = sig;
    const unlockedUntil = state.completedAt
      ? Date.parse(state.completedAt) + unlockWindowMinutes * 60_000
      : 0;
    if (state.completed && Date.now() < unlockedUntil) return;
    void armLock();
  }, [lockingAvailable, selectedApps, active, state.completed, state.completedAt, armLock, unlockWindowMinutes]);

  // The camera is the counter. Reaching the target completes the check-in in
  // the rep callback, so there is no manual +/- path to inflate reps.
  const handleCameraRep = async (delta = 1) => {
    if (repsRef.current >= target) return;
    const next = Math.min(target, repsRef.current + delta);
    repsRef.current = next;
    setRepsDone(next);
    if (next >= target) {
      // The native session can outlive a page reload, so check both the
      // in-memory arm flag and the guard status.
      const wasLocked =
        lockArmedRef.current || nativeLockingRef.current || nativeLocking || state.lockedSession;
      setActive(false);
      if (wasLocked) {
        setFinishing(true);
        const result = await completeFocusSession({ unlockWindowMinutes });
        setFinishing(false);
        if (!result.ok) {
          toast.error('Could not confirm the unlock. Check app locking and try again.');
          return;
        }
      }
      setNowTick(Date.now());
      setState((current) => ({
        ...current,
        completed: true,
        completedAt: new Date().toISOString(),
        lockedSession: wasLocked,
      }));
      setCompletedUnlocked(wasLocked);
      lockArmedRef.current = false;
      nativeLockingRef.current = false;
      setNativeLocking(false);
    }
  };

  const resetCount = () => {
    setCounterReset(value => value + 1);
    repsRef.current = 0;
    setRepsDone(0);
  };

  const start = async () => {
    resetCount();
    setCompletedUnlocked(false);
    setState((current) => ({ ...current, completed: false, completedAt: null, lockedSession: false }));
    // Locking normally armed itself when the apps were chosen; only arm
    // here as a fallback (e.g. after a manual stop).
    if (!nativeLockingRef.current) {
      autoArmSigRef.current = selectedApps.join(',');
      await armLock();
    }
    setActive(true);
  };

  const stop = async () => {
    setActive(false);
    resetCount();
    if (lockArmedRef.current || nativeLockingRef.current) {
      const result = await stopFocusLock();
      if (!result.ok) {
        toast.error('Could not confirm that app locking stopped. Check app locking and try again.');
        return;
      }
    }
    lockArmedRef.current = false;
    nativeLockingRef.current = false;
    setNativeLocking(false);
  };

  const changeActivity = (key) => {
    const next = getFocusActivity(key) || DEFAULT_FOCUS_ACTIVITY;
    setState((current) => ({
      ...current,
      activityKey: next.key,
      targetReps: next.defaultReps,
      completed: false,
      completedAt: null,
      lockedSession: false,
    }));
    resetCount();
  };

  const recheckPermissions = async () => {
    const { usageGranted: usage, overlayGranted: overlay, locking, apps } = await fetchGuardStatus();
    setUsageGranted(usage);
    setOverlayGranted(overlay);
    setNativeLocking(locking);
    nativeLockingRef.current = locking;
    if (usage) setLaunchableApps(apps);
  };

  return (
    <div className="mx-auto w-full max-w-xl space-y-3 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] md:p-6">
      <header className="relative flex items-center justify-center">
        <BackButton fallback="/profile" className="icon-button absolute left-0 flex h-11 w-11 shrink-0 items-center justify-center rounded-full">
          <ArrowLeft className="h-4 w-4" />
        </BackButton>
        <div className="min-w-0 px-12 text-center">
          <h1 className="text-xl font-black leading-tight md:text-2xl">Focus Mode</h1>
          <p className="truncate text-xs text-muted-foreground">
            {active
              ? `${Math.min(repsDone, target)} / ${target} ${activity.label.toLowerCase()}`
              : lockingAvailable
                ? 'Camera check-in · locks chosen apps'
                : 'Camera check-in · in-app only'}
          </p>
        </div>
        {lockingAvailable && !active && selectedApps.length > 0 && (
          <span className="absolute right-0 shrink-0 rounded-full bg-secondary/70 px-2.5 py-1 text-[10px] font-semibold text-muted-foreground">
            {selectedApps.length} app{selectedApps.length === 1 ? '' : 's'}
          </span>
        )}
      </header>

      {!active && (
        <GlassCard className="space-y-2 p-3.5">
          <div className="flex items-start gap-2">
            <Shield className="mt-0.5 h-4 w-4 shrink-0 text-accent-ink" />
            <div className="min-w-0">
              <p className="text-xs font-semibold leading-snug">
                {lockingAvailable ? 'Finish your reps to unlock your apps.' : 'An in-app camera check-in.'}
              </p>
              <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                {lockingAvailable
                  ? `Apps unlock for ${unlockWindowMinutes} min. Emergency calls and the dialer are never blocked.`
                  : 'This does not lock other apps on your phone. Emergency calling is never blocked.'}
              </p>
            </div>
          </div>
          <details className="group">
            <summary className="cursor-pointer list-none text-[11px] font-semibold text-accent-ink [&::-webkit-details-marker]:hidden">
              How it works
            </summary>
            <div className="mt-1.5 space-y-1.5 text-[11px] leading-relaxed text-muted-foreground">
              {lockingAvailable ? (
                <>
                  <p>While a check-in is active, Focus Mode locks the apps you choose. Completing your reps unlocks them for {unlockWindowMinutes} minutes, then they lock again. You can turn it off at any time.</p>
                  <p>Notifications can still arrive — Focus Mode gates opening chosen apps, it does not silence your phone. The camera counts reps on-device; nothing is recorded or uploaded.</p>
                </>
              ) : (
                <>
                  <p>This is an in-app focus check-in. It does <span className="font-semibold text-foreground">not</span> lock other apps on your phone, block notifications, or control system settings.</p>
                  <p>App locking is available in the Android app after you grant Usage Access and &ldquo;Display over other apps&rdquo;. Here the check-in runs in-app only. The camera counts reps on-device; nothing is recorded or uploaded.</p>
                </>
              )}
            </div>
          </details>
          {lockingAvailable && (
            <div className="flex items-center justify-between gap-3 rounded-xl bg-secondary/30 px-3 py-2">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-foreground">Relock after</p>
                <p className="text-[10px] text-muted-foreground">How long apps stay unlocked after a check-in</p>
              </div>
              <Select
                value={String(unlockWindowMinutes)}
                onValueChange={(v) => setUnlockWindowMinutes(saveFocusUnlockMinutes(Number(v)))}
              >
                <SelectTrigger className="h-9 w-[110px] rounded-xl text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {FOCUS_UNLOCK_WINDOW_OPTIONS.map((m) => (
                    <SelectItem key={m} value={String(m)}>{m} min</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </GlassCard>
      )}

      {!active && guardSupported && (
        <GlassCard className="space-y-2.5 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-accent-ink" />
              <h2 className="text-xs font-bold">App locking</h2>
            </div>
            {lockingAvailable && (
              <button
                type="button"
                onClick={() => setPickerOpen((open) => !open)}
                className="rounded-lg px-2 py-1 text-[11px] font-semibold text-accent-ink"
              >
                {pickerOpen ? 'Done' : selectedApps.length > 0 ? `Choose apps (${selectedApps.length})` : 'Choose apps'}
              </button>
            )}
          </div>

          {!usageGranted ? (
            <div className="space-y-2">
              <p className="text-[11px] leading-snug text-muted-foreground">
                Allow Usage Access so Focus can see which app is in front. It is used only on this device and never uploaded.
              </p>
              <div className="flex gap-2">
                <Button className="h-9 rounded-lg px-3 text-xs font-semibold" onClick={() => { void openUsageAccessSettings(); }}>
                  Allow usage access
                </Button>
                <Button variant="secondary" className="h-9 rounded-lg px-3 text-xs" onClick={() => { void recheckPermissions(); }}>
                  Recheck
                </Button>
              </div>
            </div>
          ) : !overlayGranted ? (
            <div className="space-y-2">
              <p className="text-[11px] leading-snug text-muted-foreground">
                Allow <span className="font-semibold text-foreground">Display over other apps</span> so the lock can cover your chosen apps. It is used only during a check-in.
              </p>
              <div className="flex gap-2">
                <Button className="h-9 rounded-lg px-3 text-xs font-semibold" onClick={() => { void openOverlaySettings(); }}>
                  Allow display over apps
                </Button>
                <Button variant="secondary" className="h-9 rounded-lg px-3 text-xs" onClick={() => { void recheckPermissions(); }}>
                  Recheck
                </Button>
              </div>
            </div>
          ) : pickerOpen ? (
            <div className="space-y-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  value={appSearch}
                  onChange={(e) => setAppSearch(e.target.value)}
                  placeholder="Search apps"
                  aria-label="Search apps to lock"
                  className="h-9 w-full rounded-lg border border-border/60 bg-secondary/40 pl-9 pr-3 text-sm outline-none focus:border-primary/60"
                />
              </div>
              <div className="flex items-center justify-between gap-2 px-1">
                <p className="text-[10px] text-muted-foreground">
                  {selectedApps.length} selected
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedApps(current => selectVisibleApps(current, filteredApps, true))}
                    className="text-[11px] font-semibold text-accent-ink"
                  >
                    Select all
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedApps(current => selectVisibleApps(current, filteredApps, false))}
                    className="text-[11px] font-semibold text-muted-foreground hover:text-foreground"
                  >
                    Unselect all
                  </button>
                </div>
              </div>
              <div className="max-h-52 space-y-0.5 overflow-y-auto">
                {filteredApps.length === 0 ? (
                  <p className="py-3 text-center text-[11px] text-muted-foreground">No apps match your search.</p>
                ) : filteredApps.map((app) => (
                  <label key={app.packageName} className="flex min-h-[40px] cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-secondary/40">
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
                      className="h-4 w-4 shrink-0 accent-primary"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{app.label}</span>
                      <span className="block truncate text-[10px] text-muted-foreground">{app.packageName}</span>
                    </span>
                  </label>
                ))}
              </div>
              <p className="text-[10px] leading-snug text-muted-foreground">
                Calls, home, Settings and Uttar Fitness are never locked. Your selection stays on this device.
              </p>
            </div>
          ) : selectedApps.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {selectedLabels.slice(0, 4).map((label, index) => (
                <span key={`${label}-${index}`} className="max-w-[45%] truncate rounded-full bg-secondary/70 px-2 py-0.5 text-[10px] font-medium">
                  {label}
                </span>
              ))}
              {selectedLabels.length > 4 && (
                <span className="rounded-full bg-secondary/70 px-2 py-0.5 text-[10px] font-medium">+{selectedLabels.length - 4}</span>
              )}
            </div>
          ) : (
            <p className="text-[11px] leading-snug text-muted-foreground">
              Pick at least one app — locking starts automatically. Or just start the check-in without locking.
            </p>
          )}
        </GlassCard>
      )}

      <GlassCard className="space-y-3 p-3.5">
        {!active ? (
          <>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label htmlFor="focus-activity" className="text-[11px] font-semibold">Movement</label>
                <Select value={state.activityKey} onValueChange={changeActivity}>
                  <SelectTrigger id="focus-activity" className="h-10 rounded-lg border-border/60 bg-background">
                    <SelectValue placeholder="Choose a movement" />
                  </SelectTrigger>
                  <SelectContent>
                    {FOCUS_ACTIVITIES.map((item) => (
                      <SelectItem key={item.key} value={item.key}>{item.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label htmlFor="focus-reps" className="text-[11px] font-semibold">Target reps</label>
                <Select value={String(state.targetReps)} onValueChange={(value) => setState((current) => ({ ...current, targetReps: Number(value), completed: false, completedAt: null }))}>
                  <SelectTrigger id="focus-reps" className="h-10 rounded-lg border-border/60 bg-background">
                    <SelectValue placeholder="Choose a rep target" />
                  </SelectTrigger>
                  <SelectContent>
                    {FOCUS_REP_OPTIONS.map((reps) => (
                      <SelectItem key={reps} value={String(reps)}>{reps} reps</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            {nativeLocking && (
              <p className="rounded-lg bg-primary/10 px-3 py-2 text-[11px] font-semibold text-accent-ink">
                Your apps are locked — start the camera to finish.
              </p>
            )}
            <Button className="h-12 w-full rounded-xl text-sm font-semibold" onClick={start} disabled={finishing}>
              <Camera className="mr-2 h-4 w-4" />
              {finishing ? 'Confirming unlock…' : nativeLocking ? 'Start camera to unlock' : 'Start camera check-in'}
            </Button>
          </>
        ) : (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between rounded-xl border border-border/60 bg-secondary/30 px-3 py-2">
              <span className="text-xs text-muted-foreground">Camera progress</span>
              <span className="text-xl font-black leading-none">
                {Math.min(repsDone, target)}
                <span className="text-sm font-semibold text-muted-foreground"> / {target} reps</span>
              </span>
            </div>
            <PoseRepCounter
              active={active}
              movement={activity.poseMovement}
              resetToken={counterReset}
              onRep={handleCameraRep}
              onClose={stop}
            />
            <div className="flex gap-2">
              <Button variant="secondary" className="h-10 flex-1 rounded-lg text-xs" onClick={resetCount}>
                <RotateCcw className="mr-1.5 h-4 w-4" /> Restart
              </Button>
              <Button variant="ghost" className="h-10 flex-1 rounded-lg text-xs text-destructive hover:text-destructive" onClick={stop}>
                <CameraOff className="mr-1.5 h-4 w-4" /> Turn off
              </Button>
            </div>
            <p className="text-center text-[10px] text-muted-foreground">
              Completes automatically at {target} reps.
            </p>
          </div>
        )}
      </GlassCard>

      {state.completed && !active && (
        <div className="flex items-start gap-2 rounded-xl border border-green-500/30 bg-green-500/10 px-3 py-2.5">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-green-500" />
          <p className="text-[11px] leading-snug">
            <span className="font-semibold">Check-in complete.</span>{' '}
            {lockedSession && unlockRemainingMs > 0
              ? `Your apps are unlocked. They lock again in ${formatCountdown(unlockRemainingMs)} (at ${reLockAt}).`
              : lockedSession
                ? `Your ${unlockWindowMinutes}-minute unlock window has ended. Start another check-in to unlock them again.`
                : 'This check-in ran without app locking. Choose apps in App locking to block them next time.'}
          </p>
        </div>
      )}

      <p className="flex items-start gap-1.5 text-[10px] leading-relaxed text-muted-foreground">
        <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
        <span><span className="font-semibold">Safety:</span> Focus Mode never blocks emergency calls. Tap Turn off during a check-in to stop. Leaving this page can leave app locking active. <PhoneCall className="inline h-3 w-3" /> Emergency access stays available.</span>
      </p>
    </div>
  );
}
