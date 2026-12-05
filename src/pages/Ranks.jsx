import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Trophy, Users, Globe2, ShieldCheck, ArrowLeft, Info } from 'lucide-react';
import GlassCard from '@/components/shared/GlassCard';
import { useAuth } from '@/lib/AuthContext';
import { HEALTH_CONNECT_PROMPT, readHealthSources } from '@/lib/healthConnect';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';

const TABS = [
  { key: 'friends', label: 'Friends', icon: Users },
  { key: 'global', label: 'Global', icon: Globe2 },
];

/** Local preview only. No XP, friend list, or public profile data is written. */
export default function Ranks() {
  const { userData, updateUserData } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState('friends');
  const [joining, setJoining] = useState(false);
  const joined = userData?.leaderboard_opt_in === true;
  const profileHealthSources = Array.isArray(userData?.health_sources) ? userData.health_sources : [];
  const hasHealthSource = readHealthSources().length > 0 || profileHealthSources.length > 0;

  const joinLeaderboard = async () => {
    if (joining) return;
    setJoining(true);
    try {
      await updateUserData({ leaderboard_opt_in: true });
      toast.success('You are in the leaderboard');
    } catch {
      toast.error('Could not save that setting. Please try again.');
    } finally {
      setJoining(false);
    }
  };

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
            ? 'Friend search, friend codes and groups are planned. They are not active yet, so no names or accounts are shown here.'
            : 'A global or league board is planned, but only after XP is verified server-side and enough testers opt in.'}
        </p>
        <div className="flex min-h-[120px] items-center justify-center rounded-2xl border border-dashed border-border/60 text-center text-xs text-muted-foreground">
          No leaderboard data yet
        </div>
      </GlassCard>

      {tab === 'friends' ? (
        <GlassCard className="space-y-2">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-accent-ink" />
            <h2 className="text-sm font-bold">Friend code</h2>
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Friends will connect through a unique @username or friend code — never through real names or email search. Your code will be generated server-side when Friends ships; nothing is generated or shared yet.
          </p>
          <div className="flex min-h-[44px] items-center justify-center rounded-xl border border-dashed border-border/60 text-xs text-muted-foreground">
            Friend code appears with v6
          </div>
        </GlassCard>
      ) : (
        <GlassCard className="space-y-2">
          <div className="flex items-center gap-2">
            <Globe2 className="h-4 w-4 text-accent-ink" />
            <h2 className="text-sm font-bold">Leagues, not a raw top-100</h2>
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Global will use opt-in leagues or percentile bands instead of a worldwide top-100, so new members are not discouraged. Display name and avatar only — no real names, email, or public profile by default.
          </p>
        </GlassCard>
      )}

      <GlassCard className="space-y-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-accent-ink" />
          <h2 className="text-sm font-bold">Safety controls</h2>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          Block, report and a full leaderboard off switch are required before Friends ships. Profile visibility stays opt-in, so nothing is public by default.
        </p>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" disabled className="flex h-11 items-center justify-center rounded-xl border border-dashed border-border/60 text-xs font-semibold text-muted-foreground opacity-70">Block (soon)</button>
          <button type="button" disabled className="flex h-11 items-center justify-center rounded-xl border border-dashed border-border/60 text-xs font-semibold text-muted-foreground opacity-70">Report (soon)</button>
        </div>
      </GlassCard>

      {joined && hasHealthSource ? (
        <GlassCard className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-4 w-4 text-green-500" />
          <div>
            <p className="text-sm font-semibold">Health source connected</p>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Step-based XP will use the source you picked once native health sync ships. You can change it any time in Profile.
            </p>
          </div>
        </GlassCard>
      ) : joined ? (
        <GlassCard className="space-y-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-accent-ink" />
            <h2 className="text-sm font-bold">Step-based XP needs a health source</h2>
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">{HEALTH_CONNECT_PROMPT}</p>
          <Button className="h-12 w-full rounded-xl text-sm font-semibold" onClick={() => navigate('/profile')}>
            Go to health settings
          </Button>
        </GlassCard>
      ) : (
        <GlassCard className="space-y-3">
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-accent-ink" />
            <h2 className="text-sm font-bold">Join the leaderboard</h2>
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {hasHealthSource
              ? 'Full workout completions earn XP; partial sessions earn reduced XP. Manual entries never earn XP.'
              : 'Connect Apple Health or Google Health first — step-based XP and the Rank tab need a connected health app. Manual entries never earn XP.'}
          </p>
          {hasHealthSource ? (
            <Button className="h-12 w-full rounded-xl text-sm font-semibold" onClick={joinLeaderboard} disabled={joining}>
              {joining ? 'Joining…' : 'Join the leaderboard'}
            </Button>
          ) : (
            <Button className="h-12 w-full rounded-xl text-sm font-semibold" onClick={() => navigate('/profile#health-data')}>
              Connect a health app first
            </Button>
          )}
        </GlassCard>
      )}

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
