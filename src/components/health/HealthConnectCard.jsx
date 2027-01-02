import { useState, useEffect } from 'react';
import {
  AlertTriangle,
  Check,
  HeartPulse,
  Link2Off,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import GlassCard from '@/components/shared/GlassCard';
import { Button } from '@/components/ui/button';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/lib/AuthContext';
import { HEALTH_METRICS, isManualField, metricForField, syncableMetrics } from '@/lib/healthMetrics';
import { HEALTH_STATUS_COPY, hasHealthConnection, localDateKey } from '@/lib/healthSync';
import {
  HEALTH_CONNECT_STORE_URL,
  isHealthSyncSupported,
  isIosHealthSupported,
  openHealthConnectSettings,
} from '@/lib/nativeHealth';
import {
  connectHealth,
  disconnectHealthForUser,
  loadHealthLog,
  readHealthLastSyncMs,
  replaceManualMetric,
  syncHealthForUser,
} from '@/lib/healthSyncRunner';
import { isHealthDeviceConnected } from '@/lib/healthDevice';
import { track } from '@/lib/usageAnalytics';
import { toast } from 'sonner';

const PRIVACY_URL = 'https://uttarfitness.pages.dev/privacy';

function StatusChip({ state }) {
  if (!state) {
    return <span className="text-[10px] font-semibold text-muted-foreground">—</span>;
  }
  const ok = state === 'granted';
  const warn = state === 'denied' || state === 'unavailable';
  const className = ok
    ? 'bg-green-500/10 text-green-500'
    : warn
      ? 'bg-amber-500/10 text-amber-500'
      : 'bg-secondary/70 text-muted-foreground';
  return (
    <span className={`rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider ${className}`}>
      {HEALTH_STATUS_COPY[state] || state}
    </span>
  );
}

function formatLastSync(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return 'Never synced yet';
  const diff = Date.now() - ms;
  if (diff < 60 * 1000) return 'Just now';
  if (diff < 60 * 60 * 1000) return `${Math.max(1, Math.round(diff / 60000))} min ago`;
  const d = new Date(ms);
  const sameDay = new Date().toDateString() === d.toDateString();
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return sameDay ? `Today, ${time}` : d.toLocaleDateString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

/**
 * Native connect/disconnect UI for the platform health store:
 * Health Connect on Android, Apple Health (HealthKit) on iOS — one
 * card, platform-routed. Renders nothing on the web.
 */
export default function HealthConnectCard({ className = '' } = {}) {
  const { user, userData, updateUserData, refreshUserData } = useAuth();
  const queryClient = useQueryClient();
  const [rationaleOpen, setRationaleOpen] = useState(false);
  const [working, setWorking] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [todayLog, setTodayLog] = useState(null);
  const [replaceConfirm, setReplaceConfirm] = useState(null);
  // Health Connect access is granted per device. The account fields sync
  // across phones, so this local marker decides whether *this* device can
  // actually read anything. A local override records the result of a
  // connect/disconnect on this screen without a state-setting effect.
  const [deviceOverride, setDeviceOverride] = useState({ uid: null, connected: null });
  const deviceConnected = deviceOverride.uid === user?.uid && deviceOverride.connected != null
    ? deviceOverride.connected
    : isHealthDeviceConnected(user?.uid);
  const setDeviceConnected = (connected) => setDeviceOverride({ uid: user?.uid, connected });

  // Manual entries for today that the next sync would otherwise leave alone.
  // Each one gets a one-tap "Use {storeName} for this?" choice.
  useEffect(() => {
    let cancelled = false;
    loadHealthLog(user?.uid || '', localDateKey())
      .then((log) => { if (!cancelled) setTodayLog(log || null); })
      .catch(() => { if (!cancelled) setTodayLog(null); });
    return () => { cancelled = true; };
  }, [user?.uid]);

  const lastSyncMs = user?.uid ? readHealthLastSyncMs(user.uid) : null;

  if (!isHealthSyncSupported()) return null;
  const iosHealth = isIosHealthSupported();
  const brandName = iosHealth ? 'Apple Health' : 'Google Health';
  const storeName = iosHealth ? 'Apple Health' : 'Health Connect';
  const provider = iosHealth ? 'apple' : 'google';

  const metricStates = userData?.health_metrics || {};
  const accountConnected = hasHealthConnection(userData);
  const elsewhere = accountConnected && !deviceConnected;
  const connected = accountConnected && deviceConnected;
  const metrics = syncableMetrics();
  const manualConflictFields = metrics
    .filter((metric) => isManualField({
      field: metric.field,
      sources: todayLog?.sources || {},
      legacyStepsSource: todayLog?.steps_source,
    }))
    .map((metric) => metric);
  const replaceLabel = replaceConfirm
    ? metricForField(replaceConfirm.field)?.label
    : null;

  const invalidateHealthQueries = () => {
    if (!user?.uid) return;
    for (const key of ['health-log-today', 'health-logs-week', 'external-workouts', 'goal-context', 'weight-logs']) {
      queryClient.invalidateQueries({ queryKey: [key, user.uid] });
    }
  };

  const reloadTodayLog = async () => {
    if (!user?.uid) return;
    try {
      const log = await loadHealthLog(user.uid, localDateKey());
      setTodayLog(log || null);
      return log;
    } catch {
      return null;
    }
  };

  const connect = async () => {
    if (!user) return;
    setWorking(true);
    track('health_permission_prompted', { provider });
    try {
      const result = await connectHealth({
        uid: user.uid,
        userData,
        updateUser: updateUserData,
      });

      if (result.ok) {
        setDeviceConnected(true);
        track('health_permission_granted', { provider });
        await reloadTodayLog();
        invalidateHealthQueries();
        if (result.sync?.status === 'written') {
          track('health_sync_completed', { provider });
          toast.success(`${brandName} connected`);
        } else {
          // Permission granted, but the store returned no readings yet.
          // Say so plainly instead of implying a sync happened.
          toast.success(`${brandName} connected — no health data yet`);
        }
      } else if (result.reason === 'denied') {
        track('health_permission_denied', { provider });
        toast('No access granted', {
          description: `You can allow individual metrics in ${storeName} settings.`,
        });
      } else if (result.reason === 'unavailable' || result.reason === 'unsupported') {
        toast.error(`${storeName} is not available`, {
          description: iosHealth
            ? 'Open the Apple Health app to check availability, then try again.'
            : 'Install Health Connect from the Play Store, then try again.',
        });
      } else {
        toast.error(`Could not connect ${storeName}`);
      }
    } catch (error) {
      console.error('Health connect failed:', error);
      toast.error('Could not connect ' + storeName);
    } finally {
      setWorking(false);
    }
  };

  const syncNow = async (options = null) => {
    const quiet = options?.quiet === true;
    if (!user) return null;
    setWorking(true);
    try {
      const existingLog = await loadHealthLog(user.uid, localDateKey());
      const result = await syncHealthForUser({
        uid: user.uid,
        existingLog,
        reason: 'manual',
        updateUser: updateUserData,
      });
      await reloadTodayLog();
      invalidateHealthQueries();

      if (!quiet) {
        if (result.status === 'written') {
          track('health_sync_completed', { provider });
          toast.success('Health data synced');
        } else if (result.status === 'empty') {
          toast('Nothing new to sync');
        } else if (result.status === 'unavailable') {
          toast.error(`${storeName} is not available`);
        } else {
          toast.error('Sync skipped');
        }
      }
      return result;
    } catch (error) {
      console.error('Health sync failed:', error);
      if (!quiet) toast.error('Could not sync health data');
      return null;
    } finally {
      setWorking(false);
    }
  };

  const confirmReplace = async () => {
    if (!user || !replaceConfirm) return;
    const field = replaceConfirm.field;
    const label = replaceLabel;
    setReplaceConfirm(null);
    setWorking(true);
    try {
      const result = await replaceManualMetric({
        uid: user.uid,
        date: localDateKey(),
        field,
      });
      if (!result.ok) {
        toast.error('Nothing to replace');
        return;
      }
      const synced = await syncNow({ quiet: true });
      if (synced?.status === 'written') {
        toast.success(
          label ? `Using ${storeName} for ${label}` : `Using ${storeName}`,
        );
      } else {
        toast(
          label
            ? `Removed your manual ${label} entry — the next sync writes the ${storeName} value.`
            : 'Removed your manual entry — the next sync writes the health value.',
        );
      }
    } catch (error) {
      console.error('Could not replace manual entry:', error);
      toast.error('Could not replace the manual entry');
    } finally {
      setWorking(false);
    }
  };

  const disconnect = async () => {
    if (!user) return;
    setWorking(true);
    try {
      const result = await disconnectHealthForUser({
        uid: user.uid,
        userData,
        refreshUser: refreshUserData,
      });
      setDeviceConnected(false);
      await reloadTodayLog();
      invalidateHealthQueries();
      toast.success(
        result.healthLogsCleaned > 0
          ? `Disconnected. Removed health data from ${result.healthLogsCleaned} day(s).`
          : `Disconnected from ${storeName}`,
      );
    } catch (error) {
      console.error('Health disconnect failed:', error);
      toast.error('Could not disconnect');
    } finally {
      setWorking(false);
      setConfirmDisconnect(false);
    }
  };

  return (
    <GlassCard className={`space-y-3 ${className}`}>
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-accent-ink">
          <HeartPulse className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-sm font-semibold">
            {brandName}
            <span className="rounded-full bg-secondary/70 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-muted-foreground">
              {storeName}
            </span>
          </p>
          <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
            {connected
              ? 'Connected on this device. Tap “Sync now” to refresh today’s metrics.'
              : elsewhere
                ? 'Connected on another device. Health access is granted per device — connect on this phone to read your steps here.'
                : 'Read-only, on-device, and only after you allow it. Your choice per metric.'}
          </p>
        </div>
      </div>

      {!connected && (
        <>
          <button
            type="button"
            onClick={() => setRationaleOpen((open) => !open)}
            aria-expanded={rationaleOpen}
            className="flex min-h-[44px] w-full items-center justify-between rounded-xl border border-border/50 bg-secondary/30 px-3 text-left text-xs font-semibold transition-colors hover:bg-secondary/50"
          >
            <span>What Uttar reads</span>
            <span className="text-[10px] font-bold uppercase tracking-wider text-accent-ink">
              {rationaleOpen ? 'Hide' : 'Show'}
            </span>
          </button>

          {rationaleOpen && (
            <ul className="space-y-1.5 rounded-xl border border-border/40 bg-secondary/20 p-3">
              {metrics.map((metric) => (
                <li key={metric.key} className="flex items-center gap-2 text-[11px] text-muted-foreground">
                  <Check className="h-3 w-3 shrink-0 text-green-500" />
                  <span className="font-semibold text-foreground">{metric.label}</span>
                  <span className="ml-auto text-[10px] uppercase tracking-wider">read only</span>
                </li>
              ))}
              <li className="flex items-start gap-2 pt-1 text-[10px] leading-relaxed text-muted-foreground">
                <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-amber-500" />
                Active calories, resting heart rate and sleep quality are not synced — enter those manually.
              </li>
            </ul>
          )}

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              onClick={connect}
              disabled={working}
              className="h-10 rounded-xl px-4 text-xs"
            >
              {working ? 'Connecting…' : elsewhere ? 'Connect on this phone' : `Connect ${brandName}`}
            </Button>
            <a
              href={PRIVACY_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-10 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground"
            >
              <ShieldCheck className="h-3.5 w-3.5" /> Privacy policy
            </a>
            {!iosHealth && (
            <a
              href={HEALTH_CONNECT_STORE_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-10 items-center px-2 text-[10px] font-semibold text-muted-foreground underline-offset-2 hover:underline"
            >
              Health Connect not installed?
            </a>
            )}
          </div>
        </>
      )}

      {connected && (
        <>
          <div className="rounded-xl border border-border/40 bg-secondary/20 px-3 py-2.5">
            <div className="flex items-center justify-between gap-3">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Source</p>
              <p className="text-[11px] font-semibold">{storeName}</p>
            </div>
            <div className="mt-1 flex items-center justify-between gap-3">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Last synced</p>
              <p className="text-[11px] font-semibold text-foreground">{formatLastSync(lastSyncMs)}</p>
            </div>
          </div>
          <ul className="divide-y divide-border/40 overflow-hidden rounded-xl border border-border/40 bg-secondary/20">
            {metrics.map((metric) => (
              <li key={metric.key} className="flex items-center justify-between gap-2 px-3 py-2">
                <span className="text-[11px] font-semibold">{metric.label}</span>
                <StatusChip state={metricStates[metric.key]} />
              </li>
            ))}
          </ul>

          {manualConflictFields.length > 0 && (
            <div className="space-y-1.5 rounded-xl border border-border/40 bg-secondary/20 p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Manual entries for today
              </p>
              {manualConflictFields.map((metric) => (
                <div key={metric.key} className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold">{metric.label}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-8 shrink-0 px-2 text-[10px]"
                    onClick={() => setReplaceConfirm({ field: metric.field })}
                  >
                    Use {storeName} for this?
                  </Button>
                </div>
              ))}
            </div>
          )}

          {HEALTH_METRICS.some((metric) => metric.enabled === false) && (
            <p className="text-[10px] leading-relaxed text-muted-foreground">
              Active calories aren&rsquo;t synced from {storeName}, so that card stays manual.
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={syncNow}
              disabled={working}
              className="h-10 gap-1.5 rounded-xl px-4 text-xs"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${working ? 'animate-spin' : ''}`} />
              {working ? 'Syncing…' : 'Sync now'}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={async () => {
                const result = await openHealthConnectSettings();
                if (!result.ok) toast.error(`Couldn't open ${storeName} settings`);
              }}
              className="h-10 rounded-xl px-3 text-xs text-muted-foreground"
            >
              Manage access
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => setConfirmDisconnect(true)}
              disabled={working}
              className="h-10 gap-1.5 rounded-xl px-3 text-xs text-destructive/70 hover:text-destructive"
            >
              <Link2Off className="h-3.5 w-3.5" /> Disconnect
            </Button>
          </div>
        </>
      )}

      <AlertDialog
        open={replaceConfirm != null}
        onOpenChange={(open) => { if (!open) setReplaceConfirm(null); }}
      >
        <AlertDialogContent className="bg-card border-border">
          <AlertDialogHeader>
            <AlertDialogTitle>Use {storeName} for this?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes today’s manual entry for {replaceLabel || 'this metric'}.
              The next sync will use a reading from {storeName} if one is available.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-xl" disabled={working}>
              Keep my entry
            </AlertDialogCancel>
            <AlertDialogAction
              className="rounded-xl bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={working}
              onClick={confirmReplace}
            >
              Use {storeName}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmDisconnect} onOpenChange={setConfirmDisconnect}>
        <AlertDialogContent className="bg-card border-border">
          <AlertDialogHeader>
            <AlertDialogTitle>Disconnect {brandName}?</AlertDialogTitle>
            <AlertDialogDescription>
              Uttar will stop reading {storeName} and delete the health values it
              synced in the last 30 days. Anything you entered yourself stays.
              {iosHealth ? ' To revoke permission, use Apple Health.' : ' You can review access in Health Connect.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-xl" disabled={working}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              className="rounded-xl bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={working}
              onClick={disconnect}
            >
              {working ? 'Disconnecting…' : 'Disconnect'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </GlassCard>
  );
}
