import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Trophy, Users, Globe2, ShieldCheck, ArrowLeft, Info } from 'lucide-react';
import GlassCard from '@/components/shared/GlassCard';

const TABS = [
  { key: 'friends', label: 'Friends', icon: Users },
  { key: 'global', label: 'Global', icon: Globe2 },
];

/** Local preview only. No XP, friend list, or public profile data is written. */
export default function Ranks() {
  const [tab, setTab] = useState('friends');

  return (
    <div className="mx-auto max-w-2xl space-y-5 p-4 pb-8 md:p-8">
      <header className="flex items-start gap-3">
        <Link to="/home" aria-label="Back to Home" className="icon-button mt-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl">
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div>
          <h1 className="text-2xl font-black md:text-3xl">Rank</h1>
          <p className="text-sm text-muted-foreground">Opt-in preview · nothing here is public yet</p>
        </div>
      </header>

      <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-border/60 bg-secondary/40 p-1.5" role="tablist" aria-label="Leaderboard scope">
        {TABS.map(({ key, label, icon: Icon }) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}
            className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-colors ${tab === key ? 'bg-card text-foreground shadow-sm ring-1 ring-border/60' : 'text-muted-foreground hover:text-foreground'}`}>
            <Icon className="h-4 w-4 text-accent-ink" /> {label}
          </button>
        ))}
      </div>

      <GlassCard className="space-y-3">
        <div className="flex items-center gap-2">
          <Trophy className="h-4 w-4 text-accent-ink" />
          <h2 className="text-sm font-bold">{tab === 'friends' ? 'Friends' : 'Global'} leaderboard</h2>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {tab === 'friends'
            ? 'Friend search, friend codes and groups are planned. they are not active yet, so no names or accounts are shown here.'
            : 'A global or league board is planned, but only after XP is verified server-side and enough testers opt in.'}
        </p>
        <div className="flex min-h-[120px] items-center justify-center rounded-2xl border border-dashed border-border/60 text-center text-xs text-muted-foreground">
          No leaderboard data yet
        </div>
      </GlassCard>

      <GlassCard className="space-y-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-accent-ink" />
          <h2 className="text-sm font-bold">How XP will work</h2>
        </div>
        <ul className="space-y-2 text-xs leading-relaxed text-muted-foreground">
          <li>• Full workout completions earn the most XP.</li>
          <li>• Partial sessions earn reduced XP based on logged sets and time.</li>
          <li>• Manually entered steps, calories, weight, sleep and food never earn XP.</li>
          <li>• XP is calculated on the server from successful log writes, not from the device.</li>
        </ul>
      </GlassCard>

      <p className="flex items-start gap-2 text-[10px] leading-relaxed text-muted-foreground">
        <Info className="mt-0.5 h-3 w-3 shrink-0" />
        This page is a local preview. It does not write anything, read anyone else’s data, or share your progress.
      </p>
    </div>
  );
}
