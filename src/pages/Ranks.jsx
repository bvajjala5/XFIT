import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  collection, doc, query, where, getDocs, getDoc, setDoc, updateDoc, addDoc,
  serverTimestamp, documentId, limit,
} from 'firebase/firestore/lite';
import { joinLeaderboardViaWorker, leaveLeaderboardViaWorker, requestFriendViaWorker } from '@/lib/socialAward';
import { Trophy, Users, Globe2, ShieldCheck, Info, Copy, Check, UserPlus } from 'lucide-react';
import GlassCard from '@/components/shared/GlassCard';
import { useAuth } from '@/lib/AuthContext';
import { db } from '@/lib/firestore';
import { HEALTH_CONNECT_PROMPT, readHealthSources } from '@/lib/healthConnect';
import { useSocialEnabled } from '@/lib/socialConfig';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';

const TABS = [
  { key: 'friends', label: 'Friends', icon: Users },
  { key: 'global', label: 'Global', icon: Globe2 },
];

const REPORT_REASONS = [
  { value: 'spam', label: 'Spam' },
  { value: 'harassment', label: 'Harassment' },
  { value: 'impersonation', label: 'Impersonation' },
  { value: 'inappropriate_handle', label: 'Inappropriate handle' },
  { value: 'inappropriate_avatar', label: 'Inappropriate avatar' },
  { value: 'other', label: 'Other' },
];

const EMPTY_ROWS = [];
const EMPTY_SET = new Set();

function finitePositive(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : 0;
}

function currentMondayKey() {
  const now = new Date();
  const diff = (now.getUTCDay() + 6) % 7;
  const monday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - diff));
  return monday.toISOString().slice(0, 10);
}

// Mirror of leagueForWeeklyXp in worker/social/xpEngine.js — keep in sync.
function leagueBandForWeeklyXp(weeklyXp) {
  const xp = finitePositive(weeklyXp);
  if (xp >= 300) return 'Diamond';
  if (xp >= 150) return 'Platinum';
  if (xp >= 75) return 'Gold';
  if (xp >= 25) return 'Silver';
  return 'Bronze';
}

async function fetchProfiles(uids) {
  const unique = [...new Set(uids.filter(Boolean))];
  const map = new Map();
  for (let i = 0; i < unique.length; i += 30) {
    const chunk = unique.slice(i, i + 30);
    if (!chunk.length) continue;
    const snap = await getDocs(query(collection(db, 'profiles'), where(documentId(), 'in', chunk)));
    snap.docs.forEach((d) => map.set(d.id, d.data()));
  }
  return map;
}

async function fetchSocialData(uid) {
  const [profileRes, pairRes, blockRes] = await Promise.allSettled([
    getDoc(doc(db, 'profiles', uid)),
    getDocs(query(collection(db, 'friendships'), where('members', 'array-contains', uid))),
    getDocs(collection(db, 'users', uid, 'blocks')),
  ]);
  return {
    profile: profileRes.status === 'fulfilled'
      ? (profileRes.value.exists() ? profileRes.value.data() : null)
      : undefined,
    pairs: pairRes.status === 'fulfilled'
      ? pairRes.value.docs.map((d) => ({ id: d.id, ...d.data() }))
      : undefined,
    blocks: blockRes.status === 'fulfilled'
      ? new Set(blockRes.value.docs.map((d) => d.id))
      : undefined,
  };
}

function Avatar({ url, handle }) {
  if (url) {
    return <img src={url} alt="" referrerPolicy="no-referrer" className="h-9 w-9 shrink-0 rounded-full object-cover" />;
  }
  return (
    <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-accent-ink">
      {(handle || '?').slice(0, 1).toUpperCase()}
    </span>
  );
}

export default function Ranks() {
  const { user, userData, updateUserData, refreshUserData } = useAuth();
  const navigate = useNavigate();
  const uid = user?.uid || '';
  const socialEnabled = useSocialEnabled(uid);
  const [tab, setTab] = useState('friends');
  const [joining, setJoining] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [handleInput, setHandleInput] = useState('');
  // Subscription state is keyed by uid and derived below, so switching
  // users/gates never needs a synchronous reset inside an effect.
  const [profileState, setProfileState] = useState(null);
  const [pairsState, setPairsState] = useState({ uid: null, rows: [] });
  const [friendProfiles, setFriendProfiles] = useState(new Map());
  const [blockedState, setBlockedState] = useState({ uid: null, set: new Set() });
  const [addMode, setAddMode] = useState('code');
  const [addValue, setAddValue] = useState('');
  const [adding, setAdding] = useState(false);
  const [reportFor, setReportFor] = useState(null);
  const [reportReason, setReportReason] = useState('spam');
  const [copied, setCopied] = useState(false);
  const [globalState, setGlobalState] = useState({ uid: null, rows: [] });

  const joined = userData?.leaderboard_opt_in === true;
  const profileHealthSources = Array.isArray(userData?.health_sources) ? userData.health_sources : [];
  const hasHealthSource = readHealthSources().length > 0 || profileHealthSources.length > 0;
  const profile = joined && profileState?.uid === uid ? profileState.data : null;
  const pairs = useMemo(
    () => (joined && socialEnabled && pairsState.uid === uid ? pairsState.rows : EMPTY_ROWS),
    [joined, socialEnabled, pairsState, uid],
  );
  const blockedUids = useMemo(
    () => (joined && socialEnabled && blockedState.uid === uid ? blockedState.set : EMPTY_SET),
    [joined, socialEnabled, blockedState, uid],
  );
  const hasClaimedProfile = !!profile;

  // Lite SDK has no listeners: load on mount/foreground/minute poll, and
  // re-load after every mutation handler below.
  const applySocialData = useCallback((data) => {
    if (!data) return;
    if (data.profile !== undefined) setProfileState({ uid, data: data.profile });
    if (data.pairs !== undefined) setPairsState({ uid, rows: data.pairs });
    if (data.blocks !== undefined) setBlockedState({ uid, set: data.blocks });
  }, [uid]);

  const refreshAfterMutation = async () => {
    if (!uid || !joined || !socialEnabled) return;
    applySocialData(await fetchSocialData(uid));
  };

  useEffect(() => {
    if (!uid || !joined || !socialEnabled) return undefined;
    let cancelled = false;
    const apply = () => {
      fetchSocialData(uid).then((data) => {
        if (!cancelled) applySocialData(data);
      });
    };
    apply();
    const onVisible = () => {
      if (document.visibilityState === 'visible') apply();
    };
    document.addEventListener('visibilitychange', onVisible);
    const timer = window.setInterval(apply, 60_000);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      window.clearInterval(timer);
    };
  }, [uid, joined, socialEnabled, applySocialData]);

  const acceptedPairs = useMemo(
    () => pairs.filter((p) => p.status === 'accepted'),
    [pairs],
  );

  useEffect(() => {
    // Accepted friends plus pending counterparts (incoming/outgoing cards
    // need their handles too, not just the friends leaderboard).
    const others = pairs
      .map((p) => (Array.isArray(p.members) ? p.members.find((m) => m !== uid) : null))
      .filter(Boolean);
    if (!others.length) return undefined;
    let cancelled = false;
    fetchProfiles(others).then((map) => { if (!cancelled) setFriendProfiles(map); }).catch(() => {});
    return () => { cancelled = true; };
  }, [pairs, uid]);

  // Live current-week global table, computed from public profiles. The
  // previous design read the Monday rollover's leaderboards doc, which
  // left mid-week joiners with an empty tab and froze the table at last
  // week's standings all week. Profiles' weekXp/weekKey are mirrored by
  // the Worker on every award, so this stays current.
  useEffect(() => {
    if (!uid || !joined || !socialEnabled) return undefined;
    let cancelled = false;
    const loadGlobal = () => {
      getDocs(query(collection(db, 'profiles'), where('public', '==', true), limit(1000)))
        .then((snap) => {
          if (cancelled) return;
          const monday = currentMondayKey();
          const rows = snap.docs.map((d) => {
            const p = d.data() || {};
            const weekXp = p.weekKey === monday ? Math.floor(finitePositive(p.weekXp)) : 0;
            return {
              uid: d.id,
              handle: p.handle || 'user',
              avatarUrl: p.avatarUrl || null,
              xpTotal: finitePositive(p.xpTotal),
              weekXp,
              league: leagueBandForWeeklyXp(weekXp),
            };
          });
          setGlobalState({ uid, rows });
        })
        .catch(() => { if (!cancelled) setGlobalState({ uid, rows: [] }); });
    };
    loadGlobal();
    const onVisible = () => { if (document.visibilityState === 'visible') loadGlobal(); };
    document.addEventListener('visibilitychange', onVisible);
    const timer = window.setInterval(loadGlobal, 60_000);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      window.clearInterval(timer);
    };
  }, [uid, joined, socialEnabled]);

  const globalRows = useMemo(
    () => (joined && socialEnabled && globalState.uid === uid ? globalState.rows : EMPTY_ROWS),
    [joined, socialEnabled, globalState, uid],
  );
  const myWeekXp = profile?.weekKey === currentMondayKey() ? Math.floor(finitePositive(profile?.weekXp)) : 0;
  const myBand = leagueBandForWeeklyXp(myWeekXp);
  const bandRows = useMemo(
    () => [...globalRows]
      .filter((row) => row.league === myBand)
      .sort((a, b) => (b.weekXp - a.weekXp)
        || (b.xpTotal - a.xpTotal)
        || String(a.handle).localeCompare(String(b.handle))),
    [globalRows, myBand],
  );

  const friendsList = useMemo(() => acceptedPairs
    .map((pair) => {
      const otherUid = pair.members.find((m) => m !== uid);
      return { pair, otherUid, profile: friendProfiles.get(otherUid) || null };
    })
    .filter((row) => row.profile && !blockedUids.has(row.otherUid))
    .sort((a, b) => (b.profile.xpTotal || 0) - (a.profile.xpTotal || 0)),
  [acceptedPairs, friendProfiles, blockedUids, uid]);

  const pendingIncoming = pairs.filter((p) => p.status === 'pending' && p.requester !== uid);
  const pendingOutgoing = pairs.filter((p) => p.status === 'pending' && p.requester === uid);
  const friendCode = userData?.friend_code || null;

  const joinLeaderboard = async () => {
    if (joining) return;
    setJoining(true);
    try {
      const handle = handleInput.trim().toLowerCase();
      if (!/^[a-z0-9_]{3,20}$/.test(handle)) {
        toast.error('Handle must be 3–20 characters: letters, numbers, underscore.');
        return;
      }
      if (!joined) await updateUserData({ leaderboard_opt_in: true });
      const result = await joinLeaderboardViaWorker(handle);
      if (!result.ok) throw new Error(result.error || 'Could not join the leaderboard. Please try again.');
      await refreshUserData?.();
      // The opt-in write above flips `joined` before the Worker creates the
      // profile, so the joined-gated effect may already have fetched (and
      // cached) a null profile — and its deps won't change again. Refetch
      // explicitly so the join screen advances without a page reload.
      if (uid) applySocialData(await fetchSocialData(uid));
      toast.success(`Welcome to Rank, @${result.handle || handle}`);
    } catch (error) {
      toast.error(error?.message || 'Could not join the leaderboard. Please try again.');
      await refreshUserData?.();
    } finally {
      setJoining(false);
    }
  };

  const leaveLeaderboard = async () => {
    if (leaving) return;
    setLeaving(true);
    try {
      const left = await leaveLeaderboardViaWorker();
      if (!left.ok) throw new Error(left.error || 'Could not leave the leaderboard. Please try again.');
      await updateUserData({ leaderboard_opt_in: false });
      await refreshUserData?.();
      toast.success('You left the leaderboard. Your profile is no longer visible.');
    } catch {
      toast.error('Could not leave the leaderboard. Please try again.');
    } finally {
      setLeaving(false);
    }
  };

  const updatePairStatus = async (pair, status, extra = {}) => {
    try {
      await updateDoc(doc(db, 'friendships', pair.id), {
        status,
        updatedAt: serverTimestamp(),
        ...(status === 'accepted' ? { acceptedAt: serverTimestamp() } : {}),
        ...extra,
      });
      await refreshAfterMutation();
    } catch {
      toast.error('Could not update that request. Please try again.');
    }
  };

  const sendFriendRequest = async () => {
    if (adding) return;
    setAdding(true);
    try {
      const value = addValue.trim();
      if (!value) return;
      // Server-side resolve + idempotent pair create/reset. The client no
      // longer probes the friendships doc directly: lite-SDK cache reads
      // after account switches produced false "already exists" answers
      // (and, pre-rules-fix, permission-denied on missing docs).
      const res = await requestFriendViaWorker(addMode, value);
      if (!res.ok) throw new Error(res.error || 'No user found.');
      if (res.status === 'accepted') {
        toast('You are already friends.');
      } else if (res.status === 'blocked') {
        toast.error('You cannot add this user.');
      } else if (res.alreadyExists) {
        toast('A request already exists for this user.');
      } else {
        setAddValue('');
        toast.success('Friend request sent');
      }
      await refreshAfterMutation();
    } catch (error) {
      toast.error(error?.message || 'Could not send that request.');
    } finally {
      setAdding(false);
    }
  };

  const blockUser = async (targetUid, handle) => {
    try {
      await setDoc(doc(db, 'users', uid, 'blocks', targetUid), {
        uid: targetUid,
        handle: handle || null,
        createdAt: serverTimestamp(),
      });
      const pair = pairs.find((p) => p.members?.includes(targetUid));
      if (pair && pair.status !== 'blocked') {
        await updateDoc(doc(db, 'friendships', pair.id), {
          status: 'blocked', blockedBy: uid, updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
      toast.success('User blocked. They will not appear in your leaderboards.');
      await refreshAfterMutation();
    } catch {
      toast.error('Could not block that user.');
    }
  };

  const submitReport = async (targetUid) => {
    try {
      await addDoc(collection(db, 'reports'), {
        reporter: uid,
        targetUid,
        targetKind: 'profile',
        reason: reportReason,
        status: 'open',
        createdAt: serverTimestamp(),
      });
      setReportFor(null);
      toast.success('Report received. We review reports within 7 days.');
      await refreshAfterMutation();
    } catch {
      toast.error('Could not send that report. Please try again.');
    }
  };

  const copyCode = async () => {
    if (!friendCode) return;
    try {
      await navigator.clipboard.writeText(friendCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Copy failed — your code is shown above.');
    }
  };

  const howXpWorks = (
    <GlassCard className="space-y-2">
      <div className="flex items-center gap-2">
        <ShieldCheck className="h-4 w-4 text-accent-ink" />
        <h2 className="text-sm font-bold">How XP works</h2>
      </div>
      <ul className="space-y-2 text-xs leading-relaxed text-muted-foreground">
        <li>• Full workout completions earn the most XP; partial sessions earn reduced XP.</li>
        <li>• Verified steps and activity from your health app earn XP when you sync.</li>
        <li>• Manually entered steps, calories, weight, sleep and food never earn XP.</li>
        <li>• XP is calculated on our servers from your saved logs, not on your device.</li>
      </ul>
    </GlassCard>
  );

  if (!socialEnabled) {
    return (
      <div className="mx-auto max-w-2xl space-y-5 p-4 pb-8 md:p-8">
        <header>
          <h1 className="text-2xl font-black md:text-3xl">Rank</h1>
          <p className="text-sm text-muted-foreground">Opt-in leaderboards</p>
        </header>
        <GlassCard className="space-y-2">
          <p className="text-sm font-semibold">Leaderboards are not open yet</p>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Rank opens soon for opted-in users. Your workouts and health sync keep working as normal in the meantime.
          </p>
        </GlassCard>
        {howXpWorks}
      </div>
    );
  }

  if (!joined || !hasClaimedProfile) {
    return (
      <div className="mx-auto max-w-2xl space-y-5 p-4 pb-8 md:p-8">
        <header>
          <h1 className="text-2xl font-black md:text-3xl">Rank</h1>
          <p className="text-sm text-muted-foreground">Opt-in leaderboards</p>
        </header>
        {hasHealthSource ? (
          <GlassCard className="space-y-3">
            <div className="flex items-center gap-2">
              <Trophy className="h-4 w-4 text-accent-ink" />
              <h2 className="text-sm font-bold">Join the leaderboard</h2>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Pick a public handle. Friends connect with your friend code or @handle — never your real name or email.
              Your profile shows only your handle, avatar, level, XP and streak to other opted-in users.
            </p>
            <div className="flex gap-2">
              <input
                value={handleInput}
                onChange={(e) => setHandleInput(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 20))}
                placeholder="@handle (3–20 chars)"
                aria-label="Choose your handle"
                className="min-h-[44px] flex-1 rounded-xl border border-border/60 bg-secondary/40 px-3 text-sm outline-none focus:border-primary/60"
              />
              <Button className="h-11 rounded-xl px-4 text-sm font-semibold" onClick={joinLeaderboard} disabled={joining || handleInput.trim().length < 3}>
                {joining ? 'Joining…' : 'Join'}
              </Button>
            </div>
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              Full workout completions earn XP; partial sessions earn reduced XP. Manual entries never earn XP.
            </p>
          </GlassCard>
        ) : (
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
        )}
        {howXpWorks}
      </div>
    );
  }

  const myGlobalRank = bandRows.findIndex((r) => r.uid === uid);

  return (
    <div className="mx-auto max-w-2xl space-y-5 p-4 pb-8 md:p-8">
      <header>
        <h1 className="text-2xl font-black md:text-3xl">Rank</h1>
        <p className="text-sm text-muted-foreground">
          @{profile?.handle} · Level {profile?.level || 1} · {profile?.xpTotal || 0} XP · {profile?.streakDays || 0}-day streak
        </p>
      </header>

      <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-border/60 bg-secondary/40 p-1.5" role="tablist" aria-label="Leaderboard scope">
        {TABS.map(({ key, label, icon: Icon }) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}
            className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-colors ${tab === key ? 'bg-card text-foreground shadow-sm ring-1 ring-border/60' : 'text-muted-foreground hover:text-foreground'}`}>
            <Icon className="h-4 w-4 text-accent-ink" /> {label}
            {key === 'friends' && pendingIncoming.length > 0 && (
              <span className="rounded-full bg-primary px-1.5 text-[10px] font-bold text-primary-foreground">{pendingIncoming.length}</span>
            )}
          </button>
        ))}
      </div>

      {tab === 'friends' ? (
        <>
          <GlassCard className="space-y-3">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-accent-ink" />
              <h2 className="text-sm font-bold">Your people</h2>
            </div>
            {friendCode && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-border/50 bg-secondary/30 px-3 py-2">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Your friend code</p>
                  <p className="text-sm font-bold tracking-widest">{friendCode}</p>
                </div>
                <Button type="button" variant="secondary" size="sm" className="h-9 rounded-xl text-xs" onClick={copyCode}>
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} {copied ? 'Copied' : 'Copy'}
                </Button>
              </div>
            )}
            <div className="flex gap-2">
              <div className="flex shrink-0 overflow-hidden rounded-xl border border-border/60">
                {['code', 'handle'].map((mode) => (
                  <button key={mode} type="button" onClick={() => setAddMode(mode)}
                    className={`min-h-[44px] px-3 text-xs font-semibold ${addMode === mode ? 'bg-primary text-primary-foreground' : 'bg-secondary/40 text-muted-foreground'}`}>
                    {mode === 'code' ? 'Code' : '@handle'}
                  </button>
                ))}
              </div>
              <input
                value={addValue}
                onChange={(e) => setAddValue(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') sendFriendRequest(); }}
                placeholder={addMode === 'code' ? 'Enter friend code' : '@username'}
                aria-label={addMode === 'code' ? 'Friend code' : 'Friend handle'}
                className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-border/60 bg-secondary/40 px-3 text-sm outline-none focus:border-primary/60"
              />
              <Button className="h-11 shrink-0 rounded-xl px-3 text-xs font-semibold" onClick={sendFriendRequest} disabled={adding || !addValue.trim()}>
                <UserPlus className="h-4 w-4" /> {adding ? '…' : 'Add'}
              </Button>
            </div>
            {pendingIncoming.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-bold text-muted-foreground">Requests waiting for you</p>
                {pendingIncoming.map((pair) => {
                  const otherUid = pair.members.find((m) => m !== uid);
                  return (
                    <div key={pair.id} className="flex items-center justify-between gap-2 rounded-xl border border-border/50 bg-secondary/30 px-3 py-2">
                      <span className="min-w-0 truncate text-xs font-semibold">@{friendProfiles.get(otherUid)?.handle || 'user'}</span>
                      <span className="flex shrink-0 gap-2">
                        <Button size="sm" className="h-9 rounded-xl text-xs" onClick={() => updatePairStatus(pair, 'accepted')}>Accept</Button>
                        <Button size="sm" variant="secondary" className="h-9 rounded-xl text-xs" onClick={() => updatePairStatus(pair, 'declined')}>Decline</Button>
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
            {pendingOutgoing.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-bold text-muted-foreground">Requests you sent</p>
                {pendingOutgoing.map((pair) => {
                  const otherUid = pair.members.find((m) => m !== uid);
                  return (
                    <div key={pair.id} className="flex items-center justify-between gap-2 rounded-xl border border-border/50 bg-secondary/30 px-3 py-2">
                      <span className="min-w-0 truncate text-xs font-semibold">@{friendProfiles.get(otherUid)?.handle || 'user'}</span>
                      <Button size="sm" variant="secondary" className="h-9 shrink-0 rounded-xl text-xs" onClick={() => updatePairStatus(pair, 'removed')}>Cancel</Button>
                    </div>
                  );
                })}
              </div>
            )}
          </GlassCard>

          <GlassCard className="space-y-1">
            <div className="flex items-center gap-2 pb-2">
              <Trophy className="h-4 w-4 text-accent-ink" />
              <h2 className="text-sm font-bold">Friends leaderboard</h2>
            </div>
            {friendsList.length === 0 ? (
              <div className="flex min-h-[100px] items-center justify-center rounded-2xl border border-dashed border-border/60 px-4 text-center text-xs text-muted-foreground">
                No friends yet. Share your friend code above — you will appear here together once requests are accepted.
              </div>
            ) : (
              <>
                <div className="flex items-center gap-3 rounded-xl bg-primary/10 px-3 py-2">
                  <span className="w-6 text-center text-xs font-bold text-accent-ink">You</span>
                  <Avatar url={profile?.avatarUrl} handle={profile?.handle} />
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold">@{profile?.handle}</span>
                  <span className="text-sm font-bold">{profile?.xpTotal || 0} XP</span>
                </div>
                {friendsList.map((row, index) => (
                  <div key={row.pair.id} className="space-y-1 px-1 py-1">
                    <div className="flex items-center gap-3">
                      <span className="w-6 text-center text-xs font-bold text-muted-foreground">{index + 1}</span>
                      <Avatar url={row.profile?.avatarUrl} handle={row.profile?.handle} />
                      <span className="min-w-0 flex-1 truncate text-sm font-semibold">@{row.profile?.handle}</span>
                      <span className="text-sm font-bold">{row.profile?.xpTotal || 0} XP</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5 pl-12">
                      <button type="button" className="rounded-lg border border-border/60 px-2 py-1 text-[11px] font-semibold text-muted-foreground" onClick={() => updatePairStatus(row.pair, 'removed')}>Remove</button>
                      <button type="button" className="rounded-lg border border-border/60 px-2 py-1 text-[11px] font-semibold text-muted-foreground" onClick={() => blockUser(row.otherUid, row.profile?.handle)}>Block</button>
                      <button type="button" className="rounded-lg border border-border/60 px-2 py-1 text-[11px] font-semibold text-muted-foreground" onClick={() => setReportFor(reportFor === row.otherUid ? null : row.otherUid)}>Report</button>
                    </div>
                    {reportFor === row.otherUid && (
                      <div className="ml-12 flex flex-wrap items-center gap-2 rounded-xl border border-border/50 bg-secondary/30 p-2">
                        <select value={reportReason} onChange={(e) => setReportReason(e.target.value)} aria-label="Report reason" className="h-9 rounded-lg border border-border/60 bg-background px-2 text-xs">
                          {REPORT_REASONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                        </select>
                        <Button size="sm" className="h-9 rounded-xl text-xs" onClick={() => submitReport(row.otherUid)}>Send report</Button>
                        <Button size="sm" variant="secondary" className="h-9 rounded-xl text-xs" onClick={() => setReportFor(null)}>Cancel</Button>
                      </div>
                    )}
                  </div>
                ))}
              </>
            )}
          </GlassCard>
        </>
      ) : (
        <GlassCard className="space-y-1">
          <div className="flex items-center gap-2 pb-2">
            <Globe2 className="h-4 w-4 text-accent-ink" />
            <h2 className="text-sm font-bold">
              {myBand} league <span className="font-semibold text-muted-foreground">· this week</span>
            </h2>
          </div>
          {bandRows.length === 0 ? (
            <div className="flex min-h-[100px] items-center justify-center rounded-2xl border border-dashed border-border/60 px-4 text-center text-xs text-muted-foreground">
              {globalRows.length === 0
                ? 'Loading this week’s league table…'
                : 'No one in this league yet — earn XP this week to appear here.'}
            </div>
          ) : (
            bandRows.map((row, index) => {
              const isMe = row.uid === uid;
              return (
                <div key={row.uid} className={`flex items-center gap-3 rounded-xl px-3 py-2 ${isMe ? 'bg-primary/10' : ''}`}>
                  <span className="w-6 text-center text-xs font-bold text-muted-foreground">{index + 1}</span>
                  <Avatar url={row.avatarUrl} handle={row.handle} />
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold">@{row.handle}{isMe ? ' (you)' : ''}</span>
                  <span className="text-sm font-bold">{row.weekXp} XP</span>
                </div>
              );
            })
          )}
          {myGlobalRank >= 0 && (
            <p className="pt-2 text-[11px] text-muted-foreground">You are #{myGlobalRank + 1} in the {myBand} league this week · {myWeekXp} weekly XP.</p>
          )}
          <p className="pt-1 text-[11px] leading-relaxed text-muted-foreground">
            Live table for this week (Monday–Sunday), ranked by weekly XP. Everyone who joined the leaderboard is included — 0 XP sits in Bronze. Handles and avatars only — no real names, email, or health values.
          </p>
        </GlassCard>
      )}

      <GlassCard className="space-y-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-accent-ink" />
          <h2 className="text-sm font-bold">Your visibility</h2>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          Only opted-in users can see your handle, avatar, level, XP and streak. Block hides a person in both
          directions. Leaving deletes your public profile, handle claim, and friend code; your XP ledger stays private.
        </p>
        <Button type="button" variant="secondary" className="h-10 rounded-xl text-xs" onClick={leaveLeaderboard} disabled={leaving}>
          {leaving ? 'Leaving…' : 'Leave leaderboard'}
        </Button>
      </GlassCard>

      {howXpWorks}

      <p className="flex items-start gap-2 text-[10px] leading-relaxed text-muted-foreground">
        <Info className="mt-0.5 h-3 w-3 shrink-0" />
        XP is calculated on our servers from your saved logs. Manually entered health values never earn XP.
      </p>
    </div>
  );
}
