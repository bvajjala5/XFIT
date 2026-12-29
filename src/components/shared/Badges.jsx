import { useMemo, useState } from 'react';
import { nextBadge } from '@/lib/progress';
import { streakStats } from '@/lib/utils';
import { toast } from 'sonner';
import { Check, LockKeyhole } from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import {
  BADGE_DEFS,
  evaluateUnlockedBadges,
  readUnlockedBadges,
  badgeProgress,
} from '@/lib/badges';
import { resolveBadgeIcon } from './badgeIcons';

export default function Badges({ logs = [], streak = 0 }) {
  const { user, userData, updateUserData } = useAuth();
  const [saving, setSaving] = useState(false);
  const uid = user?.uid;

  const earned = useMemo(
    () => evaluateUnlockedBadges({ logs, streak: Math.max(streak, streakStats(logs).best) }),
    [logs, streak],
  );

  const unlocked = useMemo(() => {
    const set = readUnlockedBadges(uid);
    earned.forEach((badge) => set.add(badge.id));
    return set;
  }, [earned, uid]);

  // BadgeWatcher owns persistence. Writing here could consume a new unlock
  // before the watcher had a chance to celebrate it.
  const [selection, setSelection] = useState(null);
  const next = nextBadge(logs, uid);
  const active = BADGE_DEFS.find(b => b.id === selection) || next || BADGE_DEFS[0];
  const earnedActive = unlocked.has(active.id);
  const pinned = userData?.pinned_badge === active.id;
  const togglePin = async () => {
    setSaving(true);
    try {
      await updateUserData({ pinned_badge: pinned ? null : active.id });
      toast.success(pinned ? 'Removed from Profile' : 'Pinned to Profile');
    } catch { toast.error('Couldn’t update Profile. Try again.'); }
    finally { setSaving(false); }
  };
  const progress = badgeProgress(active.id, logs.length, streak);

  return (
    <section className="glass rounded-3xl p-4 sm:p-5 space-y-4" aria-label="Badges">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-bold text-sm">Badges</h3>
        <span className="text-xs font-medium text-muted-foreground tabular-nums">
          {unlocked.size} of {BADGE_DEFS.length} unlocked
        </span>
      </div>
      <div className="h-1.5 rounded-full bg-secondary overflow-hidden">
        <div className="h-full primary-gradient rounded-full motion-safe:transition-[width]"
          style={{ width: `${unlocked.size / BADGE_DEFS.length * 100}%` }} />
      </div>
      <div className="grid grid-cols-5 gap-x-1 gap-y-3">
        {BADGE_DEFS.map(badge => {
          const isUnlocked = unlocked.has(badge.id);
          const Icon = resolveBadgeIcon(badge.icon);
          const selected = badge.id === active.id;
          return (
            <button type="button" key={badge.id} onClick={() => setSelection(badge.id)}
              aria-label={`${badge.label}, ${isUnlocked ? 'unlocked' : 'locked'}`}
              aria-pressed={selected} aria-controls="badge-detail"
              className="flex min-w-0 flex-col items-center gap-2 rounded-xl focus-visible:ring-2 focus-visible:ring-primary">
              <span className={`relative grid h-11 w-11 place-items-center rounded-2xl transition-colors ${
                isUnlocked ? 'bg-primary/15 text-accent-ink' : 'bg-secondary/70 text-muted-foreground'
              } ${selected ? 'ring-2 ring-primary ring-offset-2 ring-offset-background' : 'hover:bg-primary/10'}`}>
                <Icon className="h-5 w-5" aria-hidden="true" />
                {isUnlocked && <Check aria-hidden="true" className="absolute -right-1 -bottom-1 h-4 w-4 rounded-full bg-primary text-primary-foreground p-0.5" />}
              </span>
              <span className="text-[10px] sm:text-xs font-medium leading-tight break-words w-full">{badge.label}</span>
            </button>
          );
        })}
      </div>
      <div id="badge-detail" aria-live="polite" className="rounded-2xl bg-secondary/50 px-4 py-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          {earnedActive ? <Check className="h-4 w-4 text-accent-ink" /> : <LockKeyhole className="h-3.5 w-3.5" />}
          <strong>{active.label}</strong>
          <span className="ml-auto text-muted-foreground tabular-nums">
            {earnedActive ? 'Unlocked' : progress && progress.target > 1
              ? `${progress.current} / ${progress.target} ${progress.unit}` : 'Locked'}
          </span>
        </div>
        <p className="mt-1.5 text-muted-foreground">{active.desc}</p>
        {earnedActive && <button className="min-h-11 text-accent-ink font-bold" onClick={togglePin} disabled={saving}>
          {pinned ? 'Unpin from Profile' : 'Pin to Profile'}
        </button>}
      </div>
    </section>
  );
}
