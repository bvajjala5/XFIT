import { accountStorage } from '@/lib/accountStorage'
import { useCallback, useEffect, useMemo, useState } from 'react';
import { shareContent } from '@/lib/shareContent';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  collection, doc, query, where, getDocs, getDoc, setDoc, updateDoc, addDoc,
  serverTimestamp, documentId, limit,
} from 'firebase/firestore/lite';
import { joinLeaderboardViaWorker, leaveLeaderboardViaWorker, requestFriendViaWorker } from '@/lib/socialAward';
import {
  fetchGroupChallenges,
  fetchMyGroup,
  CHALLENGE_TYPE_OPTIONS,
  challengeLabel,
  challengeUnit,
  createChallengeViaWorker,
  createGroupViaWorker,
  deleteChallengeViaWorker,
  deleteGroupViaWorker,
  joinGroupViaWorker,
  leaveGroupViaWorker,
  removeGroupMemberViaWorker,
  syncChallengeViaWorker,
} from '@/lib/socialGroups';
import {
  Trophy, Users, Globe2, ShieldCheck, Info, Copy, Check, UserPlus,
  MoreHorizontal, X, UserMinus, Ban, Flag, ChevronLeft,
  UsersRound, LogOut, RefreshCw, Trash2,
} from 'lucide-react';
import GlassCard from '@/components/shared/GlassCard';
import { useAuth } from '@/lib/AuthContext';
import { db } from '@/lib/firestore';
import { HEALTH_CONNECT_PROMPT, readHealthSources } from '@/lib/healthConnect';
import { useSocialEnabled } from '@/lib/socialConfig';
import { XP_BONUS_XP } from '@/lib/xpPreview';
import { celebrateMilestone } from '@/lib/celebrations';
import { Button } from '@/components/ui/button';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { toast } from 'sonner';

const TABS = [
  { key: 'friends', label: 'Friends', icon: Users },
  { key: 'groups', label: 'Groups', icon: UsersRound },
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
  const [joinConfirmOpen, setJoinConfirmOpen] = useState(false);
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
  const [friendSheet, setFriendSheet] = useState(null);
  const [sheetMode, setSheetMode] = useState('actions');
  const [reportReason, setReportReason] = useState('spam');
  const [copied, setCopied] = useState(false);
  const [globalState, setGlobalState] = useState({ uid: null, rows: [] });
  // Friend groups + challenges (1.6.0). One group per user; membership,
  // joining and challenge progress are all server-owned.
  const [groupState, setGroupState] = useState({ uid: null, group: null });
  const [groupProfiles, setGroupProfiles] = useState(new Map());
  const [groupChallenges, setGroupChallenges] = useState({ uid: null, rows: [] });
  const [groupForm, setGroupForm] = useState({ name: '', code: '' });
  const [groupBusy, setGroupBusy] = useState('');
  const [groupCopied, setGroupCopied] = useState(false);
  const [challengeOpen, setChallengeOpen] = useState(false);
  const [challengeForm, setChallengeForm] = useState({
    type: 'workouts', target: '3', durationDays: '7', title: '',
  });
  const [challengeBusy, setChallengeBusy] = useState('');

  const joined = userData?.leaderboard_opt_in === true;
  const profileHealthSources = Array.isArray(userData?.health_sources)
    ? userData.health_sources : readHealthSources(accountStorage(uid));
  const hasHealthSource = profileHealthSources.length > 0;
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

  const loadGroup = useCallback(async () => {
    if (!uid || !joined || !socialEnabled) return;
    try {
      const group = await fetchMyGroup(uid);
      setGroupState({ uid, group });
      if (!group) {
        setGroupProfiles(new Map());
        setGroupChallenges({ uid, rows: [] });
        return;
      }
      const [profiles, challenges] = await Promise.all([
        fetchProfiles(group.memberUids || []),
        fetchGroupChallenges(group.id, uid),
      ]);
      setGroupProfiles(profiles);
      setGroupChallenges({ uid, rows: challenges });
    } catch (error) {
      console.warn('Could not load friend group:', error);
      setGroupState({ uid, group: null });
    }
  }, [uid, joined, socialEnabled]);

  useEffect(() => {
    if (!uid || !joined || !socialEnabled || tab !== 'groups') return undefined;
    let cancelled = false;
    const run = () => {
      if (!cancelled) loadGroup().catch(() => {});
    };
    run();
    const onVisible = () => {
      if (document.visibilityState === 'visible') run();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [uid, joined, socialEnabled, tab, loadGroup]);

  const myGroup = groupState.uid === uid ? groupState.group : null;
  const groupMembers = useMemo(() => {
    if (!myGroup) return EMPTY_ROWS;
    return (myGroup.memberUids || [])
      .map((memberUid) => ({ uid: memberUid, profile: groupProfiles.get(memberUid) || null }))
      .sort((a, b) => (b.profile?.xpTotal || 0) - (a.profile?.xpTotal || 0));
  }, [myGroup, groupProfiles]);
  const challenges = groupChallenges.uid === uid ? groupChallenges.rows : EMPTY_ROWS;
  const isGroupOwner = myGroup?.ownerUid === uid;

  const copyGroupCode = async () => {
    if (!myGroup?.code) return;
    try {
      await navigator.clipboard.writeText(myGroup.code);
      setGroupCopied(true);
      window.setTimeout(() => setGroupCopied(false), 2000);
    } catch {
      toast.error('Copy failed — the group code is shown above.');
    }
  };

  const createGroup = async () => {
    if (groupBusy) return;
    const name = groupForm.name.trim();
    if (name.length < 3) {
      toast.error('Group names need at least 3 characters.');
      return;
    }
    setGroupBusy('create');
    try {
      const result = await createGroupViaWorker(name);
      if (!result.ok) throw new Error(result.error || 'Could not create that group.');
      setGroupForm({ name: '', code: '' });
      toast.success('Group created — share the code with friends');
      await loadGroup();
    } catch (error) {
      toast.error(error?.message || 'Could not create that group.');
    } finally {
      setGroupBusy('');
    }
  };

  const joinGroup = async () => {
    if (groupBusy) return;
    const code = groupForm.code.trim().toUpperCase();
    if (code.length !== 8) {
      toast.error('Group codes are 8 letters or numbers.');
      return;
    }
    setGroupBusy('join');
    try {
      const result = await joinGroupViaWorker(code);
      if (!result.ok) throw new Error(result.error || 'Could not join that group.');
      setGroupForm({ name: '', code: '' });
      toast.success(result.alreadyMember ? 'You are already in that group' : 'Joined the group');
      await loadGroup();
    } catch (error) {
      toast.error(error?.message || 'Could not join that group.');
    } finally {
      setGroupBusy('');
    }
  };

  const leaveGroup = async () => {
    if (!myGroup || groupBusy) return;
    if (!window.confirm('Leave this group? Your progress in its challenges is removed.')) return;
    setGroupBusy('leave');
    try {
      const result = await leaveGroupViaWorker(myGroup.id);
      if (!result.ok) throw new Error(result.error || 'Could not leave the group.');
      toast.success('You left the group');
      await loadGroup();
    } catch (error) {
      toast.error(error?.message || 'Could not leave the group.');
    } finally {
      setGroupBusy('');
    }
  };

  const removeMember = async (memberUid, handle) => {
    if (!myGroup || groupBusy) return;
    if (!window.confirm(`Remove @${handle || 'this member'} from the group?`)) return;
    setGroupBusy(`remove:${memberUid}`);
    try {
      const result = await removeGroupMemberViaWorker(myGroup.id, memberUid);
      if (!result.ok) throw new Error(result.error || 'Could not remove that member.');
      toast.success('Member removed');
      await loadGroup();
    } catch (error) {
      toast.error(error?.message || 'Could not remove that member.');
    } finally {
      setGroupBusy('');
    }
  };

  const deleteGroup = async () => {
    if (!myGroup || groupBusy) return;
    if (!window.confirm('Delete this group and all its challenges? This cannot be undone.')) return;
    setGroupBusy('delete');
    try {
      const result = await deleteGroupViaWorker(myGroup.id);
      if (!result.ok) throw new Error(result.error || 'Could not delete the group.');
      toast.success('Group deleted');
      await loadGroup();
    } catch (error) {
      toast.error(error?.message || 'Could not delete the group.');
    } finally {
      setGroupBusy('');
    }
  };

  const createChallenge = async () => {
    if (!myGroup || challengeBusy) return;
    const target = Number(challengeForm.target);
    if (!Number.isFinite(target) || target < 1) {
      toast.error('Enter a target above 0.');
      return;
    }
    setChallengeBusy('create');
    try {
      const result = await createChallengeViaWorker({
        groupId: myGroup.id,
        type: challengeForm.type,
        target: Math.floor(target),
        durationDays: Number(challengeForm.durationDays),
        title: challengeForm.title.trim(),
      });
      if (!result.ok) throw new Error(result.error || 'Could not start that challenge.');
      setChallengeOpen(false);
      setChallengeForm({ type: 'workouts', target: '3', durationDays: '7', title: '' });
      toast.success('Challenge started');
      await loadGroup();
    } catch (error) {
      toast.error(error?.message || 'Could not start that challenge.');
    } finally {
      setChallengeBusy('');
    }
  };

  const syncChallenge = async (challengeId) => {
    if (challengeBusy) return;
    setChallengeBusy(`sync:${challengeId}`);
    try {
      const result = await syncChallengeViaWorker(challengeId);
      if (!result.ok) throw new Error(result.error || 'Could not refresh that challenge.');
      if (result.awarded > 0) {
        celebrateMilestone({
          title: 'Consistency challenge complete',
          subtitle: `+${result.awarded} XP`,
          description: 'You reached the target in your group consistency challenge.',
          icon: 'Trophy',
          kind: 'challenge',
        });
        if (uid) {
          window.dispatchEvent(new CustomEvent('xfit-xp-earned', {
            detail: { uid, kind: 'consistency_challenge', xp: result.awarded },
          }));
        }
        toast.success(`Challenge complete — +${result.awarded} XP`);
      } else {
        toast.success(result.status === 'ended' ? 'Challenge ended — final scores saved' : 'Challenge scores updated');
      }
      await loadGroup();
    } catch (error) {
      toast.error(error?.message || 'Could not refresh that challenge.');
    } finally {
      setChallengeBusy('');
    }
  };

  const deleteChallenge = async (challengeId) => {
    if (challengeBusy) return;
    if (!window.confirm('Delete this challenge?')) return;
    setChallengeBusy(`delete:${challengeId}`);
    try {
      const result = await deleteChallengeViaWorker(challengeId);
      if (!result.ok) throw new Error(result.error || 'Could not delete that challenge.');
      toast.success('Challenge deleted');
      await loadGroup();
    } catch (error) {
      toast.error(error?.message || 'Could not delete that challenge.');
    } finally {
      setChallengeBusy('');
    }
  };

  const openFriendSheet = (row) => {
    setSheetMode('actions');
    setReportReason('spam');
    setFriendSheet(row);
  };
  const closeFriendSheet = () => {
    setFriendSheet(null);
    setSheetMode('actions');
  };

  useEffect(() => {
    if (!friendSheet) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape') {
        setFriendSheet(null);
        setSheetMode('actions');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [friendSheet]);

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
      closeFriendSheet();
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
    <GlassCard data-tour="how-xp" className="space-y-2">
      <div className="flex items-center gap-2">
        <ShieldCheck className="h-4 w-4 text-accent-ink" />
        <h2 className="text-sm font-bold">How XP works</h2>
      </div>
      <ul className="space-y-2 text-xs leading-relaxed text-muted-foreground">
        <li>• Full workout completions earn XP; partial sessions earn reduced XP.</li>
        <li>• Daily habits: finish your workout (or scheduled rest day), check-in and meal log for +{XP_BONUS_XP.habits} XP once a day.</li>
        <li>• Weekly challenges: each selected challenge you complete in Achievements earns +{XP_BONUS_XP.weeklyChallenge} XP once per week.</li>
        <li>• Group consistency challenges: reach the target in a group challenge for +{XP_BONUS_XP.groupChallenge} XP once per challenge.</li>
        <li>• Steps earn 1 XP per 1,000 steps (max 20), so a walk under 1,000 steps is 0 XP.</li>
        <li>• Verified steps and activity from your health app earn XP when you sync.</li>
        <li>• Manually entered steps, calories, weight, sleep and food never earn XP.</li>
        <li>• XP is calculated on our servers from your saved logs, not on your device.</li>
        <li>• All XP shares a 100 XP daily cap.</li>
      </ul>
    </GlassCard>
  );

  if (!socialEnabled) {
    return (
      <div className="mx-auto max-w-2xl space-y-5 p-4 pb-8 md:p-8">
        <header className="text-center">
          <h1 className="text-2xl font-black md:text-3xl">Rank</h1>
          <p className="text-sm text-muted-foreground">Opt-in leaderboards</p>
        </header>
        <GlassCard className="space-y-2">
          <p className="text-sm font-semibold">Leaderboards are currently off</p>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Rank is turned off at the moment. Your workouts and health sync keep working as normal.
          </p>
        </GlassCard>
        {howXpWorks}
      </div>
    );
  }

  if (!joined || !hasClaimedProfile) {
    return (
      <div className="mx-auto max-w-2xl space-y-5 p-4 pb-8 md:p-8">
        <header className="text-center">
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
              <Button className="h-11 rounded-xl px-4 text-sm font-semibold" onClick={() => {
                const handle = handleInput.trim().toLowerCase();
                if (!/^[a-z0-9_]{3,20}$/.test(handle)) {
                  toast.error('Handle must be 3–20 characters: letters, numbers, underscore.');
                  return;
                }
                setJoinConfirmOpen(true);
              }} disabled={joining || handleInput.trim().length < 3}>
                {joining ? 'Joining…' : 'Join'}
              </Button>
            </div>
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              Workouts, daily habits, weekly challenges, group consistency challenges and synced health all earn XP.
              Partial sessions earn reduced XP; manual entries never earn XP.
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
        <AlertDialog open={joinConfirmOpen} onOpenChange={(open) => { if (!joining) setJoinConfirmOpen(open); }}>
          <AlertDialogContent className="bg-card border-border">
            <AlertDialogHeader>
              <AlertDialogTitle>Join the global leaderboard as @{handleInput.trim().toLowerCase() || '…'}?</AlertDialogTitle>
              <AlertDialogDescription>
                Other opted-in users — including the Global league — will see your handle, avatar, level, XP, and streak. Your real name, email, and health values are never shown. Leaving later deletes your public profile, handle claim, and friend code; your private XP ledger stays in your account.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel className="rounded-xl" disabled={joining}>Cancel</AlertDialogCancel>
              <AlertDialogAction className="rounded-xl" onClick={joinLeaderboard} disabled={joining}>
                {joining ? 'Joining…' : 'Join leaderboard'}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
        {howXpWorks}
      </div>
    );
  }

  const myGlobalRank = bandRows.findIndex((r) => r.uid === uid);

  return (
    <div className="mx-auto max-w-2xl space-y-5 p-4 pb-8 md:p-8">
      <header className="text-center">
        <h1 className="text-2xl font-black md:text-3xl">Rank</h1>
        <p className="text-sm text-muted-foreground">
          @{profile?.handle} · Level {profile?.level || 1} · {profile?.xpTotal || 0} XP · {profile?.streakDays || 0}-day streak
        </p>
      </header>

      <div data-tour="rank-tabs" className="grid grid-cols-3 gap-1.5 rounded-2xl border border-border/60 bg-secondary/40 p-1.5" role="tablist" aria-label="Leaderboard scope">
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
                  <button
                    key={row.pair.id}
                    type="button"
                    onClick={() => openFriendSheet(row)}
                    className="flex w-full items-center gap-3 rounded-xl px-1 py-2 text-left transition-colors hover:bg-secondary/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                  >
                    <span className="w-6 text-center text-xs font-bold text-muted-foreground">{index + 1}</span>
                    <Avatar url={row.profile?.avatarUrl} handle={row.profile?.handle} />
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold">@{row.profile?.handle}</span>
                    <span className="text-sm font-bold">{row.profile?.xpTotal || 0} XP</span>
                    <MoreHorizontal className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <span className="sr-only">Open actions for {row.profile?.handle}</span>
                  </button>
                ))}
              </>
            )}
          </GlassCard>
        </>
      ) : tab === 'groups' ? (
        !myGroup ? (
          <GlassCard className="space-y-4">
            <div className="flex items-center gap-2">
              <UsersRound className="h-4 w-4 text-accent-ink" />
              <h2 className="text-sm font-bold">Friend groups</h2>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Up to 20 opted-in friends. Groups are private: only members see the name, member
              list and challenge scores.
            </p>
            <div className="space-y-2 rounded-xl border border-border/50 bg-secondary/30 p-3">
              <label htmlFor="group-name" className="block text-[11px] font-semibold">Create a group</label>
              <div className="flex gap-2">
                <input
                  id="group-name"
                  value={groupForm.name}
                  onChange={(event) => setGroupForm((current) => ({ ...current, name: event.target.value.slice(0, 40) }))}
                  placeholder="e.g. Morning Lifters"
                  className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-border/60 bg-background px-3 text-sm outline-none focus:border-primary/60"
                />
                <Button
                  className="h-11 shrink-0 rounded-xl px-4 text-xs font-semibold"
                  onClick={createGroup}
                  disabled={groupBusy === 'create' || groupForm.name.trim().length < 3}
                >
                  {groupBusy === 'create' ? '…' : 'Create'}
                </Button>
              </div>
            </div>
            <div className="space-y-2 rounded-xl border border-border/50 bg-secondary/30 p-3">
              <label htmlFor="group-code" className="block text-[11px] font-semibold">Join with a code</label>
              <div className="flex gap-2">
                <input
                  id="group-code"
                  value={groupForm.code}
                  onChange={(event) => setGroupForm((current) => ({
                    ...current,
                    code: event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8),
                  }))}
                  placeholder="8-character code"
                  className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-border/60 bg-background px-3 text-sm uppercase tracking-widest outline-none focus:border-primary/60"
                />
                <Button
                  variant="secondary"
                  className="h-11 shrink-0 rounded-xl px-4 text-xs font-semibold"
                  onClick={joinGroup}
                  disabled={groupBusy === 'join' || groupForm.code.length !== 8}
                >
                  {groupBusy === 'join' ? '…' : 'Join'}
                </Button>
              </div>
            </div>
            <p className="text-[10px] leading-relaxed text-muted-foreground">
              You can be in one group at a time. Leaving removes your scores from its challenges.
            </p>
          </GlassCard>
        ) : (
          <>
            <GlassCard className="space-y-3">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-accent-ink">
                  <UsersRound className="h-5 w-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-sm font-bold">{myGroup.name}</h2>
                  <p className="text-[10px] text-muted-foreground">
                    {(myGroup.memberUids || []).length} of 20 members ·{' '}
                    {isGroupOwner
                      ? 'You are the owner'
                      : `Owner @${groupProfiles.get(myGroup.ownerUid)?.handle || 'member'}`}
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-between gap-2 rounded-xl border border-border/50 bg-secondary/30 px-3 py-2">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Group code</p>
                  <p className="text-sm font-bold tracking-widest">{myGroup.code}</p>
                </div>
                <Button variant="secondary" size="sm" className="h-9 rounded-xl text-xs" onClick={copyGroupCode}>
                  {groupCopied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {groupCopied ? 'Copied' : 'Copy'}
                </Button>
              </div>
              <div className="space-y-1">
                {groupMembers.map((member, index) => {
                  const isMe = member.uid === uid;
                  const memberIsOwner = member.uid === myGroup.ownerUid;
                  return (
                    <div key={member.uid} className={`flex items-center gap-2 rounded-xl px-2 py-2 ${isMe ? 'bg-primary/10' : ''}`}>
                      <span className="w-5 text-center text-[10px] font-bold text-muted-foreground">{index + 1}</span>
                      <Avatar url={member.profile?.avatarUrl} handle={member.profile?.handle} />
                      <span className="min-w-0 flex-1 truncate text-sm font-semibold">
                        @{member.profile?.handle || 'user'}
                        {isMe ? ' (you)' : ''}
                        {memberIsOwner ? ' · owner' : ''}
                      </span>
                      <span className="text-xs font-bold">{member.profile?.xpTotal || 0} XP</span>
                      {isGroupOwner && !isMe && (
                        <button
                          type="button"
                          onClick={() => removeMember(member.uid, member.profile?.handle)}
                          disabled={groupBusy === `remove:${member.uid}`}
                          aria-label={`Remove ${member.profile?.handle || 'member'}`}
                          className="rounded-lg p-1 text-muted-foreground transition-colors hover:text-destructive disabled:opacity-40"
                        >
                          <UserMinus className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <Button variant="secondary" className="h-10 gap-1.5 rounded-xl text-xs" onClick={leaveGroup} disabled={!!groupBusy}>
                  <LogOut className="h-3.5 w-3.5" /> {groupBusy === 'leave' ? 'Leaving…' : 'Leave group'}
                </Button>
                {isGroupOwner && (
                  <Button variant="secondary" className="h-10 gap-1.5 rounded-xl text-xs text-destructive" onClick={deleteGroup} disabled={!!groupBusy}>
                    <Trash2 className="h-3.5 w-3.5" /> {groupBusy === 'delete' ? 'Deleting…' : 'Delete group'}
                  </Button>
                )}
              </div>
            </GlassCard>

            <GlassCard className="space-y-3">
              <div className="flex items-center gap-2">
                <Trophy className="h-4 w-4 text-accent-ink" />
                <h2 className="flex-1 text-sm font-bold">Consistency challenges</h2>
                <Button variant="secondary" size="sm" className="h-9 rounded-xl text-xs" onClick={() => setChallengeOpen((open) => !open)}>
                  {challengeOpen ? 'Cancel' : 'New'}
                </Button>
              </div>
              {challengeOpen && (
                <div className="space-y-2 rounded-xl border border-border/50 bg-secondary/30 p-3">
                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1">
                      <span className="text-[10px] font-semibold text-muted-foreground">What counts</span>
                      <select
                        value={challengeForm.type}
                        onChange={(event) => setChallengeForm((current) => ({ ...current, type: event.target.value }))}
                        className="h-11 w-full rounded-xl border border-border/60 bg-background px-2 text-xs"
                      >
                        {CHALLENGE_TYPE_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>{option.label}</option>
                        ))}
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="text-[10px] font-semibold text-muted-foreground">
                        Target ({challengeUnit(challengeForm.type)})
                      </span>
                      <input
                        type="number"
                        inputMode="numeric"
                        min="1"
                        value={challengeForm.target}
                        onChange={(event) => setChallengeForm((current) => ({ ...current, target: event.target.value }))}
                        className="h-11 w-full rounded-xl border border-border/60 bg-background px-3 text-sm"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[10px] font-semibold text-muted-foreground">Length</span>
                      <select
                        value={challengeForm.durationDays}
                        onChange={(event) => setChallengeForm((current) => ({ ...current, durationDays: event.target.value }))}
                        className="h-11 w-full rounded-xl border border-border/60 bg-background px-2 text-xs"
                      >
                        <option value="7">7 days</option>
                        <option value="14">14 days</option>
                        <option value="30">30 days</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="text-[10px] font-semibold text-muted-foreground">Title (optional)</span>
                      <input
                        value={challengeForm.title}
                        onChange={(event) => setChallengeForm((current) => ({ ...current, title: event.target.value.slice(0, 50) }))}
                        placeholder="Auto from target"
                        className="h-11 w-full rounded-xl border border-border/60 bg-background px-3 text-sm"
                      />
                    </label>
                  </div>
                  <p className="text-[10px] leading-relaxed text-muted-foreground">
                    {CHALLENGE_TYPE_OPTIONS.find((option) => option.value === challengeForm.type)?.hint}.
                    Each member who reaches the target earns +{XP_BONUS_XP.groupChallenge} XP once per challenge.
                    Manual entries never count.
                  </p>
                  <Button className="h-11 w-full rounded-xl text-xs font-semibold" onClick={createChallenge} disabled={challengeBusy === 'create'}>
                    {challengeBusy === 'create' ? 'Starting…' : 'Start challenge'}
                  </Button>
                </div>
              )}
              {challenges.length === 0 ? (
                <div className="flex min-h-[90px] items-center justify-center rounded-2xl border border-dashed border-border/60 px-4 text-center text-xs text-muted-foreground">
                  No challenges yet. Start a 7-day streak for the group.
                </div>
              ) : (
                challenges.map((challenge) => {
                  const unit = challengeUnit(challenge.type);
                  const rows = Array.isArray(challenge.rows) ? challenge.rows : [];
                  return (
                    <div key={challenge.id} className="space-y-2 rounded-2xl border border-border/60 bg-secondary/20 p-3">
                      <div className="flex items-start gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-bold">{challenge.title}</p>
                          <p className="text-[10px] text-muted-foreground">
                            {challengeLabel(challenge.type)} · {Number(challenge.target).toLocaleString()} {unit} ·{' '}
                            {challenge.startsOn} → {challenge.endsOn}
                            {challenge.status === 'ended' ? ' · ended' : ' · active'} · +{XP_BONUS_XP.groupChallenge} XP
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => syncChallenge(challenge.id)}
                          disabled={!!challengeBusy}
                          aria-label="Refresh challenge scores"
                          className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40"
                        >
                          <RefreshCw className={`h-3.5 w-3.5 ${challengeBusy === `sync:${challenge.id}` ? 'animate-spin' : ''}`} />
                        </button>
                        {(challenge.createdBy === uid || isGroupOwner) && (
                          <button
                            type="button"
                            onClick={() => deleteChallenge(challenge.id)}
                            disabled={!!challengeBusy}
                            aria-label="Delete challenge"
                            className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:text-destructive disabled:opacity-40"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                      {rows.map((row, index) => {
                        const value = Number(row.value) || 0;
                        const pct = Math.min(100, Math.round((value / (challenge.target || 1)) * 100));
                        return (
                          <div key={row.uid} className="space-y-1">
                            <div className="flex items-center gap-2 text-[11px]">
                              <span className="w-4 text-center font-bold text-muted-foreground">{index + 1}</span>
                              <Avatar url={row.avatarUrl} handle={row.handle} />
                              <span className="min-w-0 flex-1 truncate font-semibold">
                                @{row.handle || 'user'}{row.uid === uid ? ' (you)' : ''}
                              </span>
                              <span className="font-bold">
                                {value.toLocaleString()} / {Number(challenge.target).toLocaleString()}
                              </span>
                            </div>
                            <div className="ml-12 h-1.5 overflow-hidden rounded-full bg-secondary">
                              <div
                                className="h-full rounded-full bg-primary"
                                style={{ width: `${value > 0 ? Math.max(pct, 4) : 0}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                      {challenge.status === 'active' && (
                        <p className="text-[9px] leading-relaxed text-muted-foreground">
                          Tap refresh to update scores and claim +{XP_BONUS_XP.groupChallenge} XP when you reach
                          the target. Counted from saved workouts and health-synced steps only — manual entries
                          never count.
                        </p>
                      )}
                    </div>
                  );
                })
              )}
            </GlassCard>
          </>
        )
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

      {friendSheet && createPortal(
        <div
          role="presentation"
          className="fixed inset-0 z-[80] flex items-end justify-center bg-black/70 px-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:items-center sm:pb-4"
          onClick={(event) => { if (event.target === event.currentTarget) closeFriendSheet(); }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="friend-actions-title"
            className="w-full max-w-md rounded-t-3xl border border-border bg-card p-4 shadow-xl sm:rounded-2xl"
          >
            <div className="flex items-center gap-3">
              <Avatar url={friendSheet.profile?.avatarUrl} handle={friendSheet.profile?.handle} />
              <div className="min-w-0 flex-1">
                <p id="friend-actions-title" className="truncate text-sm font-bold">@{friendSheet.profile?.handle || 'user'}</p>
                <p className="text-[11px] text-muted-foreground">{friendSheet.profile?.xpTotal || 0} XP</p>
              </div>
              <button type="button" onClick={closeFriendSheet} aria-label="Close" className="icon-button flex h-9 w-9 items-center justify-center rounded-full">
                <X className="h-4 w-4" />
              </button>
            </div>

            {sheetMode === 'actions' ? (
              <div className="mt-4 space-y-2">
                <button type="button" className="min-h-11 w-full rounded-xl bg-primary/10 px-4 py-3 text-left text-sm font-semibold text-accent-ink"
                  onClick={async () => {
                    const name = friendSheet.profile?.handle
                    const result = await shareContent({ title: 'Uttar Fitness', text: `${name ? '@' + name + ', ' : ''}I’m cheering you on! Let’s keep showing up together.` })
                    if (result === 'copied') toast.success('Cheer copied. Paste it in a message to your friend.')
                    if (result === 'failed') toast.error('Couldn’t share. Check clipboard permissions and try again.')
                  }}>
                  Share a cheer
                  <span className="block text-xs font-normal text-muted-foreground">Choose an app or copy a message to send yourself.</span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await updatePairStatus(friendSheet.pair, 'removed');
                    toast.success('Friend removed');
                    closeFriendSheet();
                  }}
                  className="flex w-full items-center gap-3 rounded-xl border border-border/60 px-3 py-3 text-left transition-colors hover:bg-secondary/40"
                >
                  <UserMinus className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">Remove friend</span>
                    <span className="block text-[10px] text-muted-foreground">They stay visible in the Global league.</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await blockUser(friendSheet.otherUid, friendSheet.profile?.handle);
                    closeFriendSheet();
                  }}
                  className="flex w-full items-center gap-3 rounded-xl border border-border/60 px-3 py-3 text-left transition-colors hover:bg-secondary/40"
                >
                  <Ban className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">Block</span>
                    <span className="block text-[10px] text-muted-foreground">Hides them in both directions.</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setSheetMode('report')}
                  className="flex w-full items-center gap-3 rounded-xl border border-border/60 px-3 py-3 text-left transition-colors hover:bg-secondary/40"
                >
                  <Flag className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">Report</span>
                    <span className="block text-[10px] text-muted-foreground">Send a private report to moderation.</span>
                  </span>
                </button>
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                <button type="button" onClick={() => setSheetMode('actions')} className="flex items-center gap-1 text-[11px] font-semibold text-muted-foreground">
                  <ChevronLeft className="h-3.5 w-3.5" /> Back
                </button>
                <label htmlFor="friend-report-reason" className="block text-[11px] font-semibold">Why are you reporting this user?</label>
                <select
                  id="friend-report-reason"
                  value={reportReason}
                  onChange={(event) => setReportReason(event.target.value)}
                  className="h-11 w-full rounded-xl border border-border/60 bg-background px-3 text-sm"
                >
                  {REPORT_REASONS.map((reason) => (
                    <option key={reason.value} value={reason.value}>{reason.label}</option>
                  ))}
                </select>
                <div className="flex gap-2">
                  <Button type="button" variant="secondary" className="h-11 flex-1 rounded-xl text-xs" onClick={() => setSheetMode('actions')}>
                    Cancel
                  </Button>
                  <Button type="button" className="h-11 flex-1 rounded-xl text-xs" onClick={() => submitReport(friendSheet.otherUid)}>
                    Send report
                  </Button>
                </div>
                <p className="text-[10px] leading-relaxed text-muted-foreground">
                  Reports are private. We review them within 7 days and can hide or suspend the profile.
                </p>
              </div>
            )}
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
