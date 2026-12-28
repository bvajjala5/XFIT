import { useEffect, useMemo } from 'react';
import { motion } from 'framer-motion';
import { useAuth } from '@/lib/AuthContext';
import {
  BADGE_DEFS,
  evaluateUnlockedBadges,
  readUnlockedBadges,
  writeUnlockedBadges,
} from '@/lib/badges';
import { resolveBadgeIcon } from './badgeIcons';

export default function Badges({ logs = [], streak = 0 }) {
  const { user } = useAuth();
  const uid = user?.uid;

  const earned = useMemo(
    () => evaluateUnlockedBadges({ logs, streak }),
    [logs, streak],
  );

  const unlocked = useMemo(() => {
    const set = readUnlockedBadges(uid);
    earned.forEach((badge) => set.add(badge.id));
    return set;
  }, [earned, uid]);

  // Persist earned badges per account so the celebration watcher and other
  // screens agree on what has already been unlocked.
  useEffect(() => {
    if (!uid) return;
    writeUnlockedBadges(uid, unlocked);
  }, [uid, unlocked]);

  const unlockedCount = unlocked.size;

  return (
    <div className="glass rounded-3xl p-5 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-bold text-sm">Badges</h3>
          <p className="text-[11px] text-muted-foreground">{unlockedCount} / {BADGE_DEFS.length} unlocked</p>
        </div>
        {/* Progress bar */}
        <div className="w-24 h-2 bg-secondary rounded-full overflow-hidden">
          <motion.div
            initial={{ width: 0 }}
            animate={{ width: `${(unlockedCount / BADGE_DEFS.length) * 100}%` }}
            transition={{ duration: 1, ease: 'easeOut' }}
            className="h-full primary-gradient rounded-full"
          />
        </div>
      </div>

      <div className="grid grid-cols-5 gap-2">
        {BADGE_DEFS.map((badge, i) => {
          const isUnlocked = unlocked.has(badge.id);
          const Icon = resolveBadgeIcon(badge.icon);
          return (
            <motion.div
              key={badge.id}
              initial={{ opacity: 0, scale: 0.7 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: i * 0.05, type: 'spring', damping: 14, stiffness: 200 }}
              title={`${badge.label} — ${badge.desc}`}
              className="relative flex flex-col items-center gap-1.5"
            >
              <div
                className={`w-12 h-12 rounded-2xl flex items-center justify-center relative
                  ${isUnlocked
                    ? 'bg-primary/15 ring-2 ring-primary/40 shadow-lg shadow-primary/10'
                    : 'bg-secondary/40 grayscale opacity-40'
                  }`}
              >
                <Icon className={`w-5 h-5 ${isUnlocked ? 'text-accent-ink' : 'text-muted-foreground'}`} />
              </div>

              <p className="text-[9px] text-center leading-tight font-medium px-0.5"
                style={{ color: isUnlocked ? 'hsl(var(--foreground))' : 'hsl(var(--muted-foreground))' }}>
                {badge.label}
              </p>

              {isUnlocked && (
                <motion.div
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  className="w-1.5 h-1.5 rounded-full bg-primary"
                />
              )}
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}
