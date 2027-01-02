import FitName from '@/components/shared/FitName'
import { accountStorage, weightUnit } from '@/lib/accountStorage'
import { ageFromBirthday, heightCmFromInput, heightInputFromCm, isBirthdayToday, normalizeBirthday } from '@/lib/profileBio'
import { useState, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { auth, googleProvider } from '@/lib/firebase';
import { db } from '@/lib/firestore';
import { EmailAuthProvider, deleteUser, reauthenticateWithCredential, reauthenticateWithPopup } from 'firebase/auth';
import { collection, getDocs, getDoc, deleteDoc, updateDoc, doc, limit, orderBy, query, where } from 'firebase/firestore/lite';
import { useAuth } from '@/lib/AuthContext';
import { Input } from '@/components/ui/input';
import useWorkoutLogs from '@/hooks/useWorkoutLogs';
import { clearAppCaches, clearUserLocalData } from '@/lib/cache';
import { queryClientInstance } from '@/lib/query-client';
import HapticSetting from '@/components/shared/HapticSetting';
import { getThemeMode, setThemeMode, THEME_KEY } from '@/lib/theme';
import { ACCENT_KEY, customColor, getAccent, isCustomAccent, setAccent, setCustomColor } from '@/lib/accent';
import { localDateStr } from '@/lib/utils';
import { buildUserDataExport, downloadJson, serializeDocument } from '@/lib/dataExport';
import { UTTAR_PRO_DAILY_LIMIT, formatProEndsOn } from '@/lib/proPlan';
import { buildInsightsCsv } from '@/lib/advancedInsightsCalc';
import useProPlan from '@/hooks/useProPlan';
import ProPaywallSheet from '@/components/profile/ProPaywallSheet';
import { isPlayBillingAvailable, openManageSubscription, unbindPlayPurchases } from '@/lib/playBilling';
import { remindersEnabled, setRemindersEnabled, ensureReminderPermission, refreshReminderSchedule, cancelReminders } from '@/lib/localReminders';
import { registerPushNotifications } from '@/lib/notifications';
import { USER_DATA_COLLECTIONS, nestedCollectionsFor } from '@/lib/userDataInventory';
import { profileInitial, profilePhotoUrl } from '@/lib/avatarUrl';
import { HEALTH_CONNECT_PROMPT, HEALTH_SOURCES, getHealthSourceLabel, normalizeHealthSources, readHealthSources, writeHealthSources } from '@/lib/healthConnect';
import HealthConnectCard from '@/components/health/HealthConnectCard';
import { isHealthSyncSupported } from '@/lib/nativeHealth';
import { EQUIPMENT_OPTIONS, normalizeEquipmentIds } from '@/lib/equipment';
import { isNativeApp } from '@/lib/platform';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import GlassCard from '@/components/shared/GlassCard';
import BrandLoader from '@/components/brand/BrandLoader';
import { LogOut, Settings, Dumbbell, Clock, Flame, Trash2, Palette, Trophy, ChevronRight, Check, Moon, Sun, Layers, Download, Database, FileSpreadsheet, HeartPulse, Shield, Crown, Bell, AlertTriangle } from 'lucide-react';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';
import { getBadgeDef } from '@/lib/badges';
import { toast } from 'sonner';
import { track } from '@/lib/usageAnalytics';

const goalLabels = {lose_weight:'Lose Weight',build_muscle:'Build Muscle',improve_endurance:'Improve Endurance',flexibility:'Flexibility'};

// Same ids the onboarding uses for "what do you enjoy".
const PREFERRED_TYPES = [
  { id: 'hiit', label: 'HIIT' },
  { id: 'strength', label: 'Strength' },
  { id: 'cardio', label: 'Cardio' },
  { id: 'yoga', label: 'Yoga' },
  { id: 'mobility', label: 'Mobility' },
];

// Equipment taxonomy lives in src/lib/equipment.js (shared with onboarding).

// One inventory for export and account deletion so the two stay in sync lives
// in src/lib/userDataInventory.js, guarded by its test.

async function readUserDataCollection(uid, name) {
  const nested = nestedCollectionsFor(name)
  if (nested.length > 0) {
    const parents = await getDocs(collection(db, 'users', uid, name))
    const rows = []
    for (const parentDoc of parents.docs) {
      const row = serializeDocument(parentDoc)
      for (const child of nested) {
        const children = await getDocs(collection(db, 'users', uid, name, parentDoc.id, child))
        row[child] = children.docs.map(serializeDocument)
      }
      rows.push(row)
    }
    return rows
  }
  const snap = await getDocs(collection(db, 'users', uid, name))
  return snap.docs.map(serializeDocument)
}

const THEME_OPTIONS = [
  { key: 'cosmic',    label: 'Dark mode', desc: 'Soft near-black', icon: Moon },
  { key: 'alabaster', label: 'Light mode', desc: 'Pure white', icon: Sun },
  { key: 'auto',      label: 'Auto mode', desc: 'Dark at night', icon: Clock },
];

// Neutral ink, or any colour the user picks. Cards and body copy stay neutral
// so the chosen colour is reserved for what is active or tappable.
const ACCENT_OPTIONS = [
  { key: 'neutral', label: 'Neutral ink', desc: 'Greys + off-whites', swatch: 'neutral' },
  { key: 'custom',  label: 'Custom colour', desc: 'Pick any colour', swatch: 'custom' },
];

// Tiny static swatches — no animation and no theme-dependent artwork.
function ThemePreview({ mode }) {
  if (mode === 'auto') {
    return (
      <div className="relative h-11 w-full overflow-hidden rounded-xl border border-border/40 bg-white">
        <div className="absolute inset-y-0 left-0 w-1/2 bg-[#141414]" />
        <span className="absolute left-2 top-2 h-1 w-6 rounded-full bg-white/30" />
        <span className="absolute right-2 top-2 h-1 w-6 rounded-full bg-black/20" />
        <span className="absolute bottom-1 left-1/2 -translate-x-1/2 rounded-full bg-secondary px-1.5 py-px text-[8px] font-bold tracking-wide text-foreground">AUTO</span>
      </div>
    );
  }
  const dark = mode === 'cosmic';
  return (
    <div className={`relative h-11 w-full overflow-hidden rounded-xl border ${dark ? 'border-white/10 bg-[#141414]' : 'border-black/10 bg-white'}`}>
      <span className={`absolute left-2 top-2 h-1 w-9 rounded-full ${dark ? 'bg-white/30' : 'bg-black/20'}`} />
      <span className={`absolute left-2 top-4 h-1 w-6 rounded-full ${dark ? 'bg-white/15' : 'bg-black/10'}`} />
    </div>
  )
}

function AccentPreview({ preset, color }) {
  const custom = preset === 'custom';
  return (
    <div className="relative h-11 w-full overflow-hidden rounded-xl border border-border/40 bg-secondary/60">
      <span className="absolute left-2 top-2 h-1.5 w-9 rounded-full bg-muted-foreground/35" />
      <span className="absolute left-2 top-5 h-1 w-6 rounded-full bg-muted-foreground/20" />
      <span
        className="absolute right-2 top-2 h-5 w-8 rounded-lg"
        style={{ backgroundColor: custom ? color : 'hsl(var(--foreground) / 0.4)' }}
      />
      <span
        className="absolute bottom-1.5 right-2 h-2 w-5 rounded-full"
        style={{ backgroundColor: custom ? color : 'hsl(var(--muted-foreground) / 0.3)', opacity: custom ? 0.65 : 1 }}
      />
    </div>
  );
}

export default function Profile() {
  const { user, userData, updateUserData, logout } = useAuth();
  // Same avatar path as the Home header: stored photo, then the Google photo,
  // then the initial. Backfilled profile photos therefore show in both places.
  const avatarPhoto = profilePhotoUrl(userData, user);
  const avatarInitial = profileInitial(userData, user);
  const birthdayToday = isBirthdayToday(userData?.birthday);
  const location = useLocation();
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportConfirming, setExportConfirming] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteReasonOpen, setDeleteReasonOpen] = useState(false);
  const [deleteReason, setDeleteReason] = useState('');
  const [deleteReasonNote, setDeleteReasonNote] = useState('');
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deletePlayAck, setDeletePlayAck] = useState(false);
  const playBilling = isPlayBillingAvailable();
  const isPasswordAccount = Boolean(user?.providerData?.some((provider) => provider.providerId === 'password'));
  const [leaderboardConfirmOpen, setLeaderboardConfirmOpen] = useState(false);
  const [exportProgress, setExportProgress] = useState('');
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [customizationOpen, setCustomizationOpen] = useState(() => location.hash === '#app-theme');
  const [prevHash, setPrevHash] = useState(location.hash);
  const [theme, setTheme] = useState(() => getThemeMode(user?.uid));
  const [accent, setAccentPreset] = useState(() => getAccent(user?.uid));
  const [hexDraft, setHexDraft] = useState(() => customColor(getAccent(user?.uid)));
  useEffect(() => {
    const uid = user?.uid;
    const store = accountStorage(uid);
    const onStorage = ({ key }) => {
      if (!key || key === store.key(THEME_KEY)) setTheme(getThemeMode(uid));
      if (!key || key === store.key(ACCENT_KEY)) {
        const saved = getAccent(uid);
        setAccentPreset(saved);
        setHexDraft(customColor(saved));
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [user?.uid]);

  const [healthSources, setHealthSources] = useState(null);
  const activeHealthSources = healthSources ?? (Array.isArray(userData?.health_sources)
    ? normalizeHealthSources(userData.health_sources)
    : readHealthSources(accountStorage(user?.uid)));
  const toggleHealthSource = async (key) => {
    const next = activeHealthSources.includes(key) ? activeHealthSources.filter((k) => k !== key) : [...activeHealthSources, key];
    setHealthSources(next);
    try {
      await updateUserData({ health_sources: next });
      writeHealthSources(next, accountStorage(user.uid));
    } catch {
      setHealthSources(null);
      toast.error('Could not save that health source. Please try again.');
    }
  };
  const hasHealthSource = activeHealthSources.length > 0;

  const handleTheme = (key) => {
    setThemeMode(key, user.uid);
    setTheme(key);
  };

  const handleAccent = (key) => {
    // Preference stays on this device; no account write and no analytics event.
    const next = key === 'custom' ? `custom:${customColor(accent)}` : key;
    setAccent(next, user.uid);
    setAccentPreset(next);
    setHexDraft(customColor(next));
  };

  const handleCustomColor = (value) => {
    setHexDraft(value);
    const applied = setCustomColor(value, user.uid);
    if (applied) setAccentPreset(applied);
  };

  // A deep link to #app-theme must open the card before the scroll below runs.
  if (location.hash !== prevHash) {
    setPrevHash(location.hash);
    if (location.hash === '#app-theme') setCustomizationOpen(true);
  }

  // Uttar AI can deep-link to a Profile card, e.g. /profile#profile-settings.
  useEffect(() => {
    if (!location.hash) return undefined;
    const id = location.hash.slice(1);
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [location.hash]);

  // Hydrate the settings form when the profile loads (adjust state during render).
  const [prevUserData, setPrevUserData] = useState(null);
  if (userData !== prevUserData) {
    setPrevUserData(userData);
    if (userData) {
      const hUnit = userData.height_unit === 'in' ? 'in' : 'cm';
      const wUnit = weightUnit(user?.uid, userData.weight_unit);
      const wKg = Number(userData.weight_kg);
      setForm({
        fitness_goal: userData.fitness_goal || '',
        experience_level: userData.experience_level || '',
        preferred_types: userData.preferred_types || [],
        equipment_access: normalizeEquipmentIds(Array.isArray(userData.equipment_access) ? userData.equipment_access : []),
        distance_unit: userData.distance_unit || 'miles',
        sex: userData.sex || '',
        birthday: normalizeBirthday(userData.birthday || ''),
        height_unit: hUnit,
        height_value: heightInputFromCm(userData.height_cm, hUnit),
        weight_unit: wUnit,
        weight_value: Number.isFinite(wKg) && wKg > 0 ? String(Math.round((wUnit === 'kg' ? wKg : wKg * 2.2046226218) * 10) / 10) : '',
      });
    }
  }

  const { logs, isError: logsError } = useWorkoutLogs();

  const handleSave = async () => {
    setSaving(true);
    try {
      const birthday = normalizeBirthday(form.birthday || '');
      const age = ageFromBirthday(birthday);
      if (birthday && age != null && age < 13) {
        toast.error('Uttar Fitness is for ages 13+. Please enter a valid birthday.');
        return;
      }
      const heightCm = heightCmFromInput(form.height_value, form.height_unit);
      const rawWeight = Number(form.weight_value);
      const weightKg = Number.isFinite(rawWeight) && rawWeight > 0
        ? Math.round((form.weight_unit === 'kg' ? rawWeight : rawWeight / 2.2046226218) * 10) / 10
        : null;
      const payload = { ...form };
      delete payload.height_value;
      delete payload.weight_value;
      await updateUserData({
        ...payload,
        birthday,
        height_cm: heightCm ?? null,
        weight_kg: weightKg,
      });
      accountStorage(user?.uid).setItem('xfit_weight_unit', form.weight_unit === 'kg' ? 'kg' : 'lbs');
      setEditing(false);
    } catch {
      toast.error('Could not save your profile. Check your connection and try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleSignOut = async () => {
    await logout();
    navigate('/', { replace: true });
  };

  const handleOpenPlaySubscriptions = async () => {
    try {
      await openManageSubscription();
    } catch (err) {
      toast.error(err?.message || 'Could not open Google Play subscriptions.');
    }
  };

  const handleDeleteAccount = async () => {
    const account = auth.currentUser;
    if (!account || account.uid !== user?.uid) {
      toast.error('Sign in again before deleting your account.');
      return;
    }
    if (isPasswordAccount && !deletePassword) {
      toast.error('Enter your password to delete your account.');
      return;
    }
    setDeletingAccount(true);
    track('deletion_requested');
    // Refresh the session before anything is removed. Without a recent sign-in
    // Firebase can reject deleteUser *after* the Firestore data is already
    // gone, leaving a half-deleted account. Google accounts on native skip
    // this because the custom auth bridge handles sessions differently.
    if (isPasswordAccount) {
      try {
        const email = user.email || auth.currentUser?.email || '';
        await reauthenticateWithCredential(
          account,
          EmailAuthProvider.credential(email, deletePassword),
        );
        setDeletePassword('');
      } catch (reauthError) {
        const code = reauthError?.code || '';
        console.warn('Password confirmation before deletion failed:', code || reauthError);
        setDeletingAccount(false);
        if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
          toast.error('Incorrect password. Account not deleted.');
        } else if (code === 'auth/too-many-requests') {
          toast.error('Too many attempts. Wait a few minutes and try again.');
        } else {
          toast.error('Could not verify your password. Account not deleted.');
        }
        return;
      }
    } else if (!isNativeApp()) {
      try {
        await reauthenticateWithPopup(account, googleProvider);
      } catch (reauthError) {
        const code = reauthError?.code || '';
        if (code === 'auth/popup-blocked') {
          setDeletingAccount(false);
          toast('Account not deleted', { description: 'Could not open Google sign-in. Allow pop-ups for this site and try again.' });
          return;
        }
        if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
          setDeletingAccount(false);
          toast('Account not deleted', { description: 'Google sign-in was cancelled, so nothing was changed.' });
          return;
        }
        setDeletingAccount(false);
        toast.error('Could not verify your Google account. Account not deleted.');
        return;
      }
    }
    if (auth.currentUser !== account) {
      setDeletingAccount(false);
      toast.error('Your sign-in changed. Account not deleted.');
      return;
    }
    // Best effort: release Play purchase-token bindings before deleting the
    // uid. The daily orphan sweep is the backstop if the Worker is unreachable.
    if (playBilling) {
      try {
        await unbindPlayPurchases();
      } catch (unbindError) {
        console.warn('Could not detach Google Play purchases before deletion:', unbindError?.message || unbindError);
      }
    }
    try {
      for (const c of USER_DATA_COLLECTIONS) {
        // Per-collection isolation: server-owned XP collections (1.4.0) deny
        // client deletes by design. A denied collection must not abort the
        // whole deletion — the server orphan sweep removes leftovers.
        try {
          const snap = await getDocs(collection(db,'users',user.uid,c));
          for (const d of snap.docs) {
            // Firestore keeps subcollections alive when a parent doc is deleted.
            for (const child of nestedCollectionsFor(c)) {
              const children = await getDocs(collection(db,'users',user.uid,c,d.id,child));
              for (const entry of children.docs) await deleteDoc(entry.ref);
            }
            await deleteDoc(d.ref);
          }
        } catch (collectionError) {
          console.warn(`Deletion skipped collection ${c} (server sweep will finish it):`, collectionError?.code);
        }
      }
      // Top-level social docs (1.4.0): best-effort here, server sweep is the
      // backstop for anything rules deny to the client.
      const safeSocialDelete = async (promise) => { try { await promise; } catch { /* sweep handles */ } };
      await safeSocialDelete(deleteDoc(doc(db, 'profiles', user.uid)));
      if (userData?.handle) await safeSocialDelete(deleteDoc(doc(db, 'handles', userData.handle)));
      if (userData?.friend_code) await safeSocialDelete(deleteDoc(doc(db, 'friendCodes', userData.friend_code)));
      await safeSocialDelete((async () => {
        const pairs = await getDocs(query(collection(db, 'friendships'), where('members', 'array-contains', user.uid)));
        for (const d of pairs.docs) await deleteDoc(d.ref);
      })());
      await safeSocialDelete((async () => {
        const mine = await getDocs(query(collection(db, 'reports'), where('reporter', '==', user.uid)));
        for (const d of mine.docs) await updateDoc(d.ref, { reporter: 'deleted-user' });
      })());
      // Remove public community workouts this user published, so deletion is complete.
      const shared = await getDocs(query(collection(db, 'sharedWorkouts'), where('sharedBy', '==', user.uid)));
      for (const d of shared.docs) await deleteDoc(d.ref);
      await deleteDoc(doc(db,'users',user.uid));
      await clearAppCaches();
      clearUserLocalData(user.uid);
      queryClientInstance.clear();
      await deleteUser(account);
      toast.success('Your account was deleted.');
      navigate('/', { replace: true });
    } catch(e) {
      console.error('Account deletion failed:', e);
      setDeletingAccount(false);
      clearUserLocalData(user.uid);
      queryClientInstance.clear();
      await clearAppCaches();
      if (e?.code === 'auth/requires-recent-login') {
        toast.error('For security, sign in again before deleting the account, then tap Delete account once more.');
      } else {
        toast.error('Could not finish deleting your account. Please sign in again and try again.');
      }
      await logout();
      navigate('/', { replace: true });
    }
  };

  const handleExportAdvancedReport = async () => {
    if (!user?.uid) return;
    if (plan?.plan !== 'pro') { setPaywallOpen(true); return; }
    try {
      const snap = await getDocs(query(collection(db, 'users', user.uid, 'checkins'), orderBy('date', 'desc'), limit(90)));
      const checkins = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      const csv = buildInsightsCsv(checkins, logs);
      const blob = new Blob([csv], { type: 'text/csv' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `uttar-fitness-report-${localDateStr()}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success('Advanced insights report downloaded');
    } catch {
      toast.error('Could not build your report right now. Try again later.');
    }
  };

  const handleExportData = async () => {
    if (!user || exporting) return;
    track('export_requested');
    setExporting(true);
    setExportProgress('Reading your profile…');
    try {
      const profileSnap = await getDoc(doc(db, 'users', user.uid));
      const collections = {};
      for (let index = 0; index < USER_DATA_COLLECTIONS.length; index += 1) {
        const name = USER_DATA_COLLECTIONS[index];
        setExportProgress(`Reading ${index + 1} of ${USER_DATA_COLLECTIONS.length} collections…`);
        collections[name] = await readUserDataCollection(user.uid, name);
      }
      setExportProgress('Preparing your download…');
      const shared = await getDocs(query(collection(db, 'sharedWorkouts'), where('sharedBy', '==', user.uid)));
      collections.sharedWorkouts = shared.docs.map(serializeDocument);

      const payload = buildUserDataExport(user.uid, {
        profile: profileSnap.exists() ? serializeDocument(profileSnap) : null,
        ...collections,
      });
      const filename = `uttar-fitness-data-${localDateStr()}.json`;
      if (!downloadJson(filename, payload)) throw new Error('Download unavailable');
      track('export_succeeded');
      toast.success('Your data export is downloading');
    } catch (error) {
      track('export_failed');
      console.error('Data export failed:', error);
      toast.error("Couldn't export your data. Please try again.");
    } finally {
      setExporting(false);
      setExportProgress('');
      setExportConfirming(false);
    }
  };

  const totalMins = Math.round(logs.reduce((s,l)=>s+(l.duration_seconds||0),0)/60);
  const totalCals = logs.reduce((s,l)=>s+(l.calories_burned||0),0);

  const plan = useProPlan();
  const [paywallOpen, setPaywallOpen] = useState(false);
  const [demoCrown, setDemoCrown] = useState(false);
  // Reopen the paywall when the Pro features tour ends (AppLayout
  // dispatches this after navigating back to Profile).
  useEffect(() => {
    const reopen = () => setPaywallOpen(true);
    window.addEventListener('xfit:reopen-paywall', reopen);
    return () => window.removeEventListener('xfit:reopen-paywall', reopen);
  }, []);

  // While the Pro tour's crown stop is showing, render a demo crown so
  // free-plan users can see what Pro members get (they have none yet).
  useEffect(() => {
    const onStep = (event) => setDemoCrown(String(event.detail?.selector || '').includes('pro-crown'));
    window.addEventListener('xfit:tour-step', onStep);
    return () => { window.removeEventListener('xfit:tour-step', onStep); setDemoCrown(false); };
  }, []);
  const [remindersOn, setRemindersOn] = useState(() => isNativeApp() && remindersEnabled());
  const [pushRegistered, setPushRegistered] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushPermission, setPushPermission] = useState(() => {
    try { return typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'; } catch { return 'unsupported'; }
  });
  const enablePushAlerts = async () => {
    if (!user?.uid || pushBusy) return;
    setPushBusy(true);
    try {
      const token = await registerPushNotifications(user.uid);
      const permission = (() => {
        try { return typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'; } catch { return 'unsupported'; }
      })();
      setPushPermission(permission);
      setPushRegistered(Boolean(token));
      if (token) toast.success('Push alerts on');
      else if (permission === 'denied') toast.error('Notifications are blocked', { description: 'Allow Uttar Fitness notifications in your phone or browser settings, then try again.' });
      else toast('Push alerts are unavailable on this device');
    } catch {
      toast.error('Could not enable push alerts');
    } finally {
      setPushBusy(false);
    }
  };

  return (
    <div className="overflow-x-hidden p-4 md:p-8 max-w-2xl mx-auto space-y-6">
      <div className="text-center space-y-3">
        <div className="relative mx-auto h-20 w-20" data-tour="pro-crown">
          <div className={`flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-primary/20 ${birthdayToday ? 'ring-2 ring-pink-400/30 border border-pink-400/50' : ''}`}>
            {avatarPhoto ? <img src={avatarPhoto} alt="Profile" className="h-full w-full object-cover" referrerPolicy="no-referrer"/> : <span className="text-xl font-bold text-accent-ink" aria-hidden="true">{avatarInitial}</span>}
          </div>
          {birthdayToday && <span aria-hidden="true" title="Happy birthday!" className="pointer-events-none absolute -left-2 -top-3 text-2xl leading-none drop-shadow-sm">🎈</span>}
          {(plan?.plan === 'pro' || demoCrown) && (
            <span aria-hidden="true" title="Uttar Pro" className="pointer-events-none absolute -right-1.5 -top-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-amber-400 text-amber-950 shadow ring-2 ring-background">
              <Crown className="h-4 w-4" fill="currentColor" strokeWidth={1.5} />
            </span>
          )}
        </div>
        <div className="w-full min-w-0">
          <FitName className="text-2xl font-bold">{userData?.full_name||'Athlete'}</FitName>
          <p className="break-all text-sm text-muted-foreground">{userData?.email}</p>
        </div>
        <div className="flex items-center justify-center gap-2 flex-wrap">
          {userData?.fitness_goal && <span className="text-accent-ink text-xs bg-primary/10 px-3 py-1 rounded-full capitalize">{goalLabels[userData.fitness_goal]||userData.fitness_goal}</span>}
          {userData?.experience_level && <span className="text-xs bg-secondary text-secondary-foreground px-3 py-1 rounded-full capitalize">{userData.experience_level}</span>}
        </div>
      </div>
      <div className="space-y-2">
        <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">All-time totals</p>
        {logsError && <p role="alert" className="text-xs text-destructive">Couldn&rsquo;t load workouts right now. Check your connection and try again later.</p>}
        <div className="grid grid-cols-3 gap-3">
          <GlassCard className="text-center"><Dumbbell className="text-accent-ink w-4 h-4 mx-auto mb-1"/><div className="text-xl font-bold">{logs.length}</div><div className="text-[10px] text-muted-foreground">Workouts</div></GlassCard>
          <GlassCard className="text-center"><Clock className="w-4 h-4 text-accent-ink mx-auto mb-1"/><div className="text-xl font-bold">{totalMins}</div><div className="text-[10px] text-muted-foreground">Minutes</div></GlassCard>
          <GlassCard className="text-center"><Flame className="w-4 h-4 text-accent-ink mx-auto mb-1"/><div className="text-xl font-bold">{totalCals}</div><div className="text-[10px] text-muted-foreground">Calories</div></GlassCard>
        </div>
      </div>
      <GlassCard id="subscription" data-tour="pro-subscription" className="scroll-mt-24 space-y-2">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-2"><Crown className="w-4 h-4 text-accent-ink" /> Subscription</p>
        {plan === null ? (
          <p className="text-sm text-muted-foreground">Checking your plan…</p>
        ) : plan.plan === 'pro' ? (
          <div className="space-y-1.5 text-sm">
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">Plan</span>
              <span className="font-semibold text-accent-ink">Uttar Pro</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">AI uses</span>
              <span className="font-semibold">{plan.dailyLimit} credits/day</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">Ends on</span>
              <span className="font-semibold">{formatProEndsOn(plan.proUntil)} · {plan.daysLeft} {plan.daysLeft === 1 ? 'day' : 'days'} left</span>
            </div>
            <Button type="button" variant="secondary" className="mt-1 w-full rounded-xl" onClick={() => setPaywallOpen(true)}>
              About Uttar Pro
            </Button>
          </div>
        ) : (
          <div className="space-y-1.5 text-sm">
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">Plan</span>
              <span className="font-semibold">Standard</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">AI uses</span>
              <span className="font-semibold">{plan.dailyLimit} credits/day</span>
            </div>
            <p className="pt-1 text-xs leading-relaxed text-muted-foreground">
              Uttar Pro ($4.99/month) raises this to {UTTAR_PRO_DAILY_LIMIT} credits/day.
            </p>
            <Button type="button" variant="secondary" className="mt-1 w-full rounded-xl" onClick={() => setPaywallOpen(true)}>
              <Crown className="h-4 w-4" /> Preview Pro
            </Button>
          </div>
        )}
      </GlassCard>
      <GlassCard className="space-y-2">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-2"><Bell className="w-4 h-4 text-accent-ink" /> Reminders</p>
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-medium">Workout, meal &amp; check-in reminders</p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
              At your usual workout time, meal times if unlogged, a daily check-in nudge, a Sunday week-in-review, and a heads-up before Pro ends.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={remindersOn}
            aria-label="Phone reminders"
            onClick={async () => {
              if (remindersOn) {
                setRemindersOn(false);
                setRemindersEnabled(false);
                await cancelReminders();
                return;
              }
              const granted = await ensureReminderPermission();
              if (!granted) {
                toast.error('Notifications are off', { description: 'Allow notifications for Uttar Fitness in Android Settings > Apps > Uttar Fitness > Notifications, then try again.' });
                return;
              }
              setRemindersEnabled(true);
              setRemindersOn(true);
              toast.success('Phone reminders on');
              if (user?.uid) await refreshReminderSchedule(user.uid);
            }}
            className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${remindersOn ? 'bg-primary' : 'bg-secondary'}`}
          >
            <span className={`absolute top-1 h-5 w-5 rounded-full bg-background shadow transition-all ${remindersOn ? 'left-6' : 'left-1'}`} />
          </button>
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-border/30 pt-3">
          <div className="min-w-0">
            <p className="text-sm font-medium">Push alerts</p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
              Turn on workout reminders for this device.
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={pushBusy || pushRegistered || pushPermission === 'unsupported'}
            onClick={enablePushAlerts}
            className="shrink-0 rounded-xl"
          >
            {pushRegistered ? 'On' : pushBusy ? 'Enabling…' : pushPermission === 'unsupported' ? 'Unavailable' : pushPermission === 'granted' ? 'Refresh alerts' : 'Enable'}
          </Button>
        </div>
      </GlassCard>
      <GlassCard id="profile-settings" className={`scroll-mt-24 transition-shadow ${location.hash === '#profile-settings' ? 'ring-2 ring-primary/60' : ''}`}>
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-semibold flex items-center gap-2"><Settings className="w-4 h-4 text-accent-ink"/> Profile Settings</h2>
          {!editing && <Button variant="secondary" size="sm" className="rounded-full text-xs" onClick={()=>setEditing(true)}>Edit</Button>}
        </div>
        {editing ? (
          <div className="space-y-4">
            <div className="space-y-2"><span className="text-sm font-medium">Fitness Goal</span><Select value={form.fitness_goal} onValueChange={v=>setForm({...form,fitness_goal:v})}><SelectTrigger className="rounded-xl bg-secondary/50 border-0"><SelectValue placeholder="Select goal"/></SelectTrigger><SelectContent><SelectItem value="lose_weight">Lose Weight</SelectItem><SelectItem value="build_muscle">Build Muscle</SelectItem><SelectItem value="improve_endurance">Improve Endurance</SelectItem><SelectItem value="flexibility">Flexibility</SelectItem></SelectContent></Select></div>
            <div className="space-y-2"><span className="text-sm font-medium">Experience Level</span><Select value={form.experience_level} onValueChange={v=>setForm({...form,experience_level:v})}><SelectTrigger className="rounded-xl bg-secondary/50 border-0"><SelectValue placeholder="Select level"/></SelectTrigger><SelectContent><SelectItem value="beginner">Beginner</SelectItem><SelectItem value="intermediate">Intermediate</SelectItem><SelectItem value="advanced">Advanced</SelectItem></SelectContent></Select></div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2"><span className="text-sm font-medium">Sex</span><Select value={form.sex || ''} onValueChange={v=>setForm({...form,sex:v})}><SelectTrigger className="rounded-xl bg-secondary/50 border-0"><SelectValue placeholder="Select"/></SelectTrigger><SelectContent><SelectItem value="female">Female</SelectItem><SelectItem value="male">Male</SelectItem><SelectItem value="prefer_not_to_say">Prefer not to say</SelectItem></SelectContent></Select></div>
              <div className="space-y-2"><label htmlFor="profile-birthday" className="text-sm font-medium">Birthday</label><Input id="profile-birthday" type="date" value={form.birthday || ''} onChange={e=>setForm({...form,birthday:e.target.value})} className="rounded-xl bg-secondary/50 border-0 h-10" /></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2"><span className="text-sm font-medium">Height</span><div className="flex gap-1"><Input type="number" min="0" inputMode="decimal" value={form.height_value || ''} onChange={e=>setForm({...form,height_value:e.target.value})} placeholder={form.height_unit === 'in' ? '67' : '170'} className="rounded-xl bg-secondary/50 border-0 h-10" /><button type="button" onClick={()=>{ const next=form.height_unit==='cm'?'in':'cm'; const cm=heightCmFromInput(form.height_value, form.height_unit); setForm(f=>({...f,height_unit:next,height_value:cm?heightInputFromCm(cm,next):f.height_value})); }} className="soft-button h-10 min-w-[44px] px-2 text-xs text-muted-foreground">{form.height_unit || 'cm'}</button></div></div>
              <div className="space-y-2"><span className="text-sm font-medium">Weight</span><div className="flex gap-1"><Input type="number" min="0" inputMode="decimal" value={form.weight_value || ''} onChange={e=>setForm({...form,weight_value:e.target.value})} placeholder={form.weight_unit === 'kg' ? '70' : '154'} className="rounded-xl bg-secondary/50 border-0 h-10" /><button type="button" onClick={()=>{ const next=form.weight_unit==='kg'?'lbs':'kg'; const raw=Number(form.weight_value); const kg = Number.isFinite(raw)&&raw>0 ? (form.weight_unit==='kg'?raw:raw/2.2046226218) : null; setForm(f=>({...f,weight_unit:next,weight_value:kg!=null?String(Math.round((next==='kg'?kg:kg*2.2046226218)*10)/10):f.weight_value})); }} className="soft-button h-10 min-w-[44px] px-2 text-xs text-muted-foreground">{form.weight_unit || 'lbs'}</button></div></div>
            </div>
            <div className="space-y-2">
              <span className="text-sm font-medium">Preferred workouts</span>
              <p className="text-[11px] leading-relaxed text-muted-foreground">What you enjoy — used to suggest sessions and shape your week.</p>
              <div className="flex flex-wrap gap-1.5">
                {PREFERRED_TYPES.map(({ id, label }) => {
                  const active = (form.preferred_types || []).includes(id);
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setForm((prev) => {
                        const current = prev.preferred_types || [];
                        return {
                          ...prev,
                          preferred_types: active
                            ? current.filter((t) => t !== id)
                            : [...current, id],
                        };
                      })}
                      className={`pill-button text-xs ${active ? 'border-transparent bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground' : ''}`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="space-y-2">
              <span className="text-sm font-medium">Equipment you have</span>
              <p className="text-[11px] leading-relaxed text-muted-foreground">Uttar AI uses this to build workouts you can actually do.</p>
              <div className="flex flex-wrap gap-1.5">
                {EQUIPMENT_OPTIONS.map(({ id, label }) => {
                  const active = (form.equipment_access || []).includes(id);
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setForm((prev) => {
                        const current = prev.equipment_access || [];
                        const next = active ? current.filter((t) => t !== id) : [...current, id];
                        // "No equipment" is mutually exclusive with equipment picks.
                        const cleaned = id === 'none'
                          ? (active ? [] : ['none'])
                          : next.filter((t) => t !== 'none');
                        return { ...prev, equipment_access: cleaned };
                      })}
                      className={`pill-button text-xs ${active ? 'border-transparent bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground' : ''}`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="space-y-2"><span className="text-sm font-medium">Distance Unit</span><Select value={form.distance_unit} onValueChange={v=>setForm({...form,distance_unit:v})}><SelectTrigger className="rounded-xl bg-secondary/50 border-0"><SelectValue placeholder="Select unit"/></SelectTrigger><SelectContent><SelectItem value="miles">Miles</SelectItem><SelectItem value="kilometers">Kilometers</SelectItem><SelectItem value="meters">Meters</SelectItem></SelectContent></Select></div>
            <div className="flex gap-2"><Button className="flex-1 rounded-xl" onClick={handleSave} disabled={saving}>{saving?'Saving...':'Save Changes'}</Button><Button variant="secondary" className="rounded-xl" onClick={()=>setEditing(false)}>Cancel</Button></div>
          </div>
        ) : (
          <div className="space-y-3 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">Goal</span><span className="capitalize">{goalLabels[userData?.fitness_goal]||'Not set'}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Level</span><span className="capitalize">{userData?.experience_level||'Not set'}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Sex</span><span className="capitalize">{({female:'Female',male:'Male',prefer_not_to_say:'Prefer not to say'})[userData?.sex] || 'Not set'}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Birthday</span><span>{userData?.birthday || 'Not set'}{ageFromBirthday(userData?.birthday) != null ? ` (${ageFromBirthday(userData?.birthday)})` : ''}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Height</span><span>{userData?.height_cm ? `${userData.height_cm} cm` : 'Not set'}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Weight</span><span>{userData?.weight_kg ? `${userData.weight_kg} kg` : 'Not set'}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Preferred</span><span className="capitalize">{(userData?.preferred_types||[]).join(', ')||'Not set'}</span></div>
            <div className="flex justify-between gap-4"><span className="text-muted-foreground shrink-0">Equipment</span><span className="text-right capitalize">{(userData?.equipment_access||[]).map((id) => EQUIPMENT_OPTIONS.find((o)=>o.id===id)?.label || id).join(', ') || 'Not set'}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Distance Unit</span><span className="capitalize">{userData?.distance_unit||'miles'}</span></div>
          </div>
        )}
      </GlassCard>
      <GlassCard data-tour="leaderboard-card" className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-accent-ink">
            <Trophy className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold">Leaderboard</p>
            <p className="text-[10px] leading-relaxed text-muted-foreground">
              Off by default. Connect a health app first, then turn this on to join the optional leaderboard. Your profile is visible only to other opted-in users, and only while you stay joined.
            </p>
          </div>
        </div>
        <button type="button" role="switch" aria-checked={userData?.leaderboard_opt_in === true}
          aria-label="Turn leaderboard on or off"
          disabled={saving}
          onClick={async () => {
            const next = userData?.leaderboard_opt_in !== true;
            if (next && !hasHealthSource) {
              toast('Connect a health app first', {
                description: 'Step-based XP and the Rank tab need a connected health app — Google Health Connect in the Android app.',
                action: {
                  label: 'Choose health app',
                  onClick: () => document.getElementById('health-data')?.scrollIntoView({ behavior: 'smooth', block: 'center' }),
                },
              });
              document.getElementById('health-data')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
              return;
            }
            if (next) {
              // Ask first: turning this on adds the Rank tab, and joining
              // the leaderboard from there makes a public profile.
              setLeaderboardConfirmOpen(true);
              return;
            }
            try {
              if (!next && userData?.handle) {
                // Leaving deletes the public projection, handle claim, and
                // friend code server-side (ledger stays private to the user).
                const { leaveLeaderboardViaWorker } = await import('@/lib/socialAward');
                const left = await leaveLeaderboardViaWorker();
                if (!left.ok) throw new Error(left.error || 'leave failed');
              }
              await updateUserData({ leaderboard_opt_in: next });
              toast.success(next ? 'Rank tab added' : 'Rank tab hidden');
            } catch {
              toast.error('Could not save that setting. Please try again.');
            }
          }}
          className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${userData?.leaderboard_opt_in === true ? 'bg-primary' : 'bg-secondary'}`}>
          <span className={`absolute top-1 h-5 w-5 rounded-full bg-primary-foreground shadow transition-all ${userData?.leaderboard_opt_in === true ? 'left-6' : 'left-1'}`} />
        </button>
      </GlassCard>
      {userData?.leaderboard_opt_in === true && !hasHealthSource && (
        <GlassCard className="space-y-2">
          <p className="text-xs font-semibold flex items-center gap-2"><Trophy className="w-4 h-4 text-accent-ink"/> Step-based XP needs a health source</p>
          <p className="text-xs leading-relaxed text-muted-foreground">{HEALTH_CONNECT_PROMPT}</p>
          <Button variant="secondary" size="sm" className="h-10 rounded-xl text-xs" onClick={() => document.getElementById('health-data')?.scrollIntoView({ behavior: 'smooth', block: 'center' })}>
            Choose a health app below
          </Button>
        </GlassCard>
      )}
      {userData?.leaderboard_opt_in === true && hasHealthSource && (
        <GlassCard className="space-y-2">
          <p className="text-xs font-semibold flex items-center gap-2"><Check className="w-4 h-4 text-accent-ink" /> Health sources chosen</p>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {activeHealthSources.map((key) => getHealthSourceLabel(key)).join(', ')} are selected. Step-based XP uses them in the Android app after you connect and sync there — manual entries never earn XP.
          </p>
        </GlassCard>
      )}

      <GlassCard id="app-theme" className={`scroll-mt-24 transition-shadow ${location.hash === '#app-theme' ? 'ring-2 ring-primary/60' : ''}`}>
        <button
          type="button"
          onClick={() => setCustomizationOpen((open) => !open)}
          aria-expanded={customizationOpen}
          aria-controls="customization-content"
          className="-mx-2 flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl px-2 text-left transition-colors hover:bg-secondary/40 hover:text-accent-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
        >
          <span className="flex min-w-0 items-center gap-2">
            <Palette className="h-4 w-4 shrink-0 text-accent-ink" />
            <span className="min-w-0">
              <span className="block text-sm font-semibold">Customization</span>
              <span className="block text-[10px] leading-relaxed text-muted-foreground">
                Theme, accent and haptic feedback on this device.
              </span>
            </span>
          </span>
          <ChevronRight className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${customizationOpen ? 'rotate-90' : ''}`} />
        </button>

        {customizationOpen && (
        <div id="customization-content" className="space-y-4 pt-4">
        <HapticSetting />
        <div className="space-y-2">
          <div className="flex items-center gap-1.5">
            <Moon className="h-3 w-3 text-muted-foreground" />
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Theme</p>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {THEME_OPTIONS.map(({ key, label, desc, icon: Icon }) => {
              const selected = theme === key
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleTheme(key)}
                  aria-pressed={selected}
                  className={`relative min-h-[96px] rounded-2xl border p-2 text-left transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 sm:min-h-[104px] ${
                    selected
                      ? 'border-primary/70 bg-primary/10 ring-2 ring-primary/25'
                      : 'border-border/40 bg-secondary/40 hover:border-primary/30 hover:bg-secondary/70'
                  }`}
                >
                  {selected && (
                    <span className="absolute right-1.5 top-1.5 z-10 flex h-5 w-5 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-md">
                      <Check className="h-3 w-3" strokeWidth={3} />
                    </span>
                  )}
                  <ThemePreview mode={key} />
                  <div className="mt-2 flex items-center gap-1 px-0.5">
                    <Icon className={`h-3 w-3 shrink-0 ${selected ? 'text-accent-ink' : 'text-muted-foreground'}`} />
                    <span className="line-clamp-2 text-[11px] font-semibold">{label}</span>
                  </div>
                  <div className="line-clamp-2 px-0.5 text-[9px] text-muted-foreground">{desc}</div>
                </button>
              )
            })}
          </div>
          <p className="text-[10px] leading-relaxed text-muted-foreground">
            Dark and Light stay put. Auto switches to Light at 7am and Dark at 7pm, with a smooth fade.
          </p>
        </div>

        <div className="border-t border-border/30 pt-3 space-y-2">
          <div className="flex items-center gap-1.5">
            <Layers className="h-3 w-3 text-muted-foreground" />
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Accent</p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {ACCENT_OPTIONS.map(({ key, label, desc, swatch }) => {
              const selected = key === 'custom' ? isCustomAccent(accent) : accent === key
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleAccent(key)}
                  aria-pressed={selected}
                  className={`relative min-h-[96px] rounded-2xl border p-2 text-left transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 sm:min-h-[104px] ${
                    selected
                      ? 'border-primary/70 bg-primary/10 ring-2 ring-primary/25'
                      : 'border-border/40 bg-secondary/40 hover:border-primary/30 hover:bg-secondary/70'
                  }`}
                >
                  {selected && (
                    <span className="absolute right-1.5 top-1.5 z-10 flex h-5 w-5 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-md">
                      <Check className="h-3 w-3" strokeWidth={3} />
                    </span>
                  )}
                  <AccentPreview preset={swatch} color={customColor(accent)} />
                  <div className="mt-2 truncate px-0.5 text-[11px] font-semibold">{label}</div>
                  <div className="truncate px-0.5 text-[9px] text-muted-foreground">
                    {key === 'custom' && isCustomAccent(accent) ? customColor(accent) : desc}
                  </div>
                </button>
              )
            })}
          </div>
          {isCustomAccent(accent) && (
            <div className="flex items-center gap-2 rounded-xl border border-border/40 bg-secondary/40 p-2">
              <input
                type="color"
                aria-label="Choose custom accent colour"
                value={customColor(accent)}
                onChange={(event) => handleCustomColor(event.target.value)}
                className="h-10 w-12 shrink-0 cursor-pointer rounded-xl border-0 bg-transparent p-0"
              />
              <input
                type="text"
                aria-label="Accent colour hex"
                value={hexDraft}
                onChange={(event) => handleCustomColor(event.target.value)}
                spellCheck={false}
                maxLength={7}
                placeholder="#3b82f6"
                className="h-10 min-w-0 flex-1 rounded-xl border border-border/60 bg-background px-3 font-mono text-xs uppercase focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
              />
            </div>
          )}
          <p className="text-[10px] leading-relaxed text-muted-foreground">
            Neutral ink stays monochrome. Custom colours tint every active control, icon, progress bar and accent glow — including the centre AI action and the active tab. Ordinary text, cards and borders stay neutral.
          </p>
        </div>
        </div>
        )}
      </GlassCard>
        <div id="health-data" className="space-y-3 scroll-mt-24">
          <HealthConnectCard />
          {!isHealthSyncSupported() && (
            <GlassCard className="space-y-2">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Health data</p>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Choose a health-app preference. In the Android and iPhone apps you can connect your health app; the web app can&rsquo;t read health data. Your pick is saved on this device and in your profile.
              </p>
              <div className="space-y-2 pt-1">
                {HEALTH_SOURCES.map(({ key, label, service, platform, description }) => {
                  const selected = activeHealthSources.includes(key);
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => toggleHealthSource(key)}
                      aria-pressed={selected}
                      className={`flex min-h-[52px] w-full items-start gap-3 rounded-xl border p-3 text-left transition-colors ${selected ? 'border-primary bg-primary/10' : 'border-border/50 bg-secondary/30 hover:bg-secondary/50'}`}
                    >
                      <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${selected ? 'bg-primary/15 text-accent-ink' : 'bg-secondary/70 text-muted-foreground'}`}>
                        <HeartPulse className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="text-sm font-semibold">{label}</span>
                          <span className="rounded-full bg-secondary/70 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-muted-foreground">{platform} · {service}</span>
                        </span>
                        <span className="mt-0.5 block text-[10px] leading-relaxed text-muted-foreground">{description}</span>
                      </span>
                      <span className={`shrink-0 text-[10px] font-bold uppercase tracking-wider ${selected ? 'text-accent-ink' : 'text-muted-foreground'}`}>{selected ? 'Selected' : 'Save preference'}</span>
                    </button>
                  );
                })}
              </div>
              <p className="text-[10px] leading-relaxed text-muted-foreground">
                Health sync is opt-in, read-only and on-device. Google Health (Health Connect) works in the
                Android app and Apple Health works in the iPhone app; the web app can&rsquo;t read health data. Nothing is read silently in the background.
              </p>
            </GlassCard>
          )}
        </div>
      <GlassCard id="advanced-data" className="space-y-2 scroll-mt-24">
            <button
              type="button"
              onClick={() => setAdvancedOpen((open) => !open)}
              aria-expanded={advancedOpen}
              className="-mx-2 flex min-h-[44px] w-full items-center justify-between rounded-xl px-2 text-left transition-colors hover:bg-secondary/40 hover:text-accent-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
            >
              <span className="flex items-center gap-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                <Database className="h-4 w-4" /> Advanced / Data tools
              </span>
              <ChevronRight className={`h-4 w-4 text-muted-foreground transition-transform ${advancedOpen ? 'rotate-90' : ''}`} />
            </button>
            {advancedOpen && (
              <div className="space-y-3 pt-1">
                <button
                  type="button"
                  onClick={() => setExportConfirming(true)}
                  disabled={exporting}
                  className="-mx-2 flex min-h-[44px] w-full items-center justify-between rounded-xl px-2 text-sm transition-colors hover:bg-secondary/40 hover:text-accent-ink disabled:opacity-60"
                >
                  <span className="flex min-w-0 items-center gap-3"><Download className="h-4 w-4 shrink-0 text-muted-foreground" /> <span className="min-w-0 truncate">{exporting && exportProgress ? exportProgress : 'Export Data'}</span></span>
                  <ChevronRight className="h-4 w-4 text-muted-foreground" />
                </button>
                <p className="text-[10px] leading-relaxed text-muted-foreground">Downloads a JSON copy of your workouts, nutrition, runs, health logs and preferences. It stays on your device.</p>
                <div className="border-t border-border/30" />
                <button
                  type="button"
                  onClick={() => navigate('/run?import=1')}
                  className="-mx-2 flex min-h-[44px] w-full items-center justify-between rounded-xl px-2 text-sm transition-colors hover:bg-secondary/40 hover:text-accent-ink"
                >
                  <span className="flex items-center gap-3"><FileSpreadsheet className="h-4 w-4 text-muted-foreground" /> Import runs from a file</span>
                  <ChevronRight className="h-4 w-4 text-muted-foreground" />
                </button>
                <p className="text-[10px] leading-relaxed text-muted-foreground">CSV, GPX and TCX files are parsed on your device. Preview the runs first; re-importing the same activity won’t create duplicates.</p>
                <div className="border-t border-border/30" />
                <button
                  type="button"
                  onClick={handleExportAdvancedReport}
                  className="-mx-2 flex min-h-[44px] w-full items-center justify-between rounded-xl px-2 text-sm transition-colors hover:bg-secondary/40 hover:text-accent-ink"
                >
                  <span className="flex items-center gap-3"><Download className="h-4 w-4 shrink-0 text-muted-foreground" /> Advanced insights report (CSV)</span>
                  <span className="flex shrink-0 items-center gap-2">
                    {plan?.plan !== 'pro' && (
                      <span className="rounded-full bg-amber-400/15 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-amber-600 dark:text-amber-400">Pro</span>
                    )}
                    <ChevronRight className="h-4 w-4 text-muted-foreground" />
                  </span>
                </button>
                <p className="text-[10px] leading-relaxed text-muted-foreground">90-day readiness, workouts and patterns in one CSV file.{plan?.plan !== 'pro' ? ' Uttar Pro feature.' : ''}</p>
                <div className="border-t border-border/30" />
                <p className="text-[10px] leading-relaxed text-muted-foreground">On Android, Google Health (Health Connect) sync is available in the Android app; on iPhone, Apple Health sync is available in the iOS app. The web app cannot access your device’s health store. If you connect, the app reads permitted metrics when you open it or sync manually and saves them to your account. It cannot write to your health store.</p>
              </div>
            )}
          </GlassCard>
          <GlassCard className="space-y-2">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">My Fitness</p>
            <Link to="/focus" data-tour="focus-link" className="-mx-2 flex min-h-[44px] items-center justify-between rounded-xl px-2 text-sm transition-colors hover:bg-secondary/40 hover:text-accent-ink"><span className="flex items-center gap-3"><Shield className="w-4 h-4 text-accent-ink" /> Focus Mode</span><span className="flex items-center gap-2 text-[10px] text-muted-foreground">Android app locking <ChevronRight className="w-4 h-4" /></span></Link>
            <div className="border-t border-border/30" />
            <Link to="/history" className="-mx-2 flex min-h-[44px] items-center justify-between rounded-xl px-2 text-sm transition-colors hover:bg-secondary/40 hover:text-accent-ink"><span className="flex items-center gap-3"><Dumbbell className="w-4 h-4 text-accent-ink" /> Workout History</span><ChevronRight className="w-4 h-4 text-muted-foreground" /></Link>
            <div className="border-t border-border/30" />
            <Link to="/achievements" className="flex min-h-11 items-center justify-between text-sm"><span className="flex items-center gap-3"><Trophy className="h-4 w-4 text-accent-ink" /> Achievements{getBadgeDef(userData?.pinned_badge) && <span className="text-xs text-accent-ink">★ {getBadgeDef(userData.pinned_badge).label}</span>}</span><ChevronRight className="h-4 w-4" /></Link>
            <Link to="/records" className="-mx-2 flex min-h-[44px] items-center justify-between rounded-xl px-2 text-sm transition-colors hover:bg-secondary/40 hover:text-accent-ink"><span className="flex items-center gap-3"><Trophy className="w-4 h-4 text-accent-ink" /> Personal Records</span><ChevronRight className="w-4 h-4 text-muted-foreground" /></Link>
          </GlassCard>
          <GlassCard className="space-y-2">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Legal</p>
            <Link to="/terms" className="-mx-2 flex min-h-[44px] items-center justify-between rounded-xl px-2 text-sm transition-colors hover:bg-secondary/40 hover:text-accent-ink"><span>Terms of Service</span><ChevronRight className="w-4 h-4 text-muted-foreground" /></Link>
            <div className="border-t border-border/30" />
            <Link to="/privacy" className="-mx-2 flex min-h-[44px] items-center justify-between rounded-xl px-2 text-sm transition-colors hover:bg-secondary/40 hover:text-accent-ink"><span>Privacy Policy</span><ChevronRight className="w-4 h-4 text-muted-foreground" /></Link>
            <div className="border-t border-border/30" />
            <Link to="/changelog" className="-mx-2 flex min-h-[44px] items-center justify-between rounded-xl px-2 text-sm transition-colors hover:bg-secondary/40 hover:text-accent-ink"><span>Changelog</span><ChevronRight className="w-4 h-4 text-muted-foreground" /></Link>
            <div className="border-t border-border/30" />
            <Link to="/status" className="-mx-2 flex min-h-[44px] items-center justify-between rounded-xl px-2 text-sm transition-colors hover:bg-secondary/40 hover:text-accent-ink"><span>Status &amp; reliability</span><ChevronRight className="w-4 h-4 text-muted-foreground" /></Link>
            <div className="border-t border-border/30" />
            <a href="mailto:uttarfitness.support@gmail.com" onClick={() => track('support_contacted', { destination: 'email' })}
              className="-mx-2 flex min-h-[44px] items-center justify-between rounded-xl px-2 text-sm transition-colors hover:bg-secondary/40 hover:text-accent-ink">
              <span>Contact Support</span><ChevronRight className="w-4 h-4 text-muted-foreground" />
            </a>
          </GlassCard>
          <Button variant="secondary" className="w-full rounded-xl h-12 text-destructive hover:text-destructive" onClick={handleSignOut}><LogOut className="w-4 h-4 mr-2"/>Sign Out</Button>
      <AlertDialog open={leaderboardConfirmOpen} onOpenChange={(open) => { if (!saving) setLeaderboardConfirmOpen(open); }}>
        <AlertDialogContent className="bg-card border-border">
          <AlertDialogHeader>
            <AlertDialogTitle>Turn on the leaderboard?</AlertDialogTitle>
            <AlertDialogDescription>
              This adds the Rank tab. Nothing is public yet — you choose a handle in Rank to join, and only then do other opted-in users see your handle, avatar, level, XP, and streak. Your real name, email, and health values are never shown.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-xl" disabled={saving}>Cancel</AlertDialogCancel>
            <AlertDialogAction className="rounded-xl" disabled={saving} onClick={async () => {
              setSaving(true);
              try {
                await updateUserData({ leaderboard_opt_in: true });
                toast.success('Rank tab added — pick a handle in Rank to join the leaderboard');
              } catch {
                toast.error('Could not save that setting. Please try again.');
              } finally {
                setSaving(false);
              }
            }}>
              {saving ? 'Saving…' : 'Turn on'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={exportConfirming} onOpenChange={(open) => { if (!exporting) setExportConfirming(open) }}>
        <AlertDialogContent className="bg-card border-border">
          <AlertDialogHeader>
            <AlertDialogTitle>Export your data</AlertDialogTitle>
            <AlertDialogDescription>
              Downloads one JSON file with your profile and {USER_DATA_COLLECTIONS.length} collections — workouts, nutrition, runs, health logs, and preferences. The file stays on your device.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-xl" disabled={exporting}>Cancel</AlertDialogCancel>
            <AlertDialogAction className="rounded-xl" onClick={handleExportData} disabled={exporting}>
              {exporting ? 'Preparing…' : 'Download JSON'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={deleteReasonOpen} onOpenChange={(open) => { if (!deletingAccount) { setDeleteReasonOpen(open); if (!open) { setDeleteReason(''); setDeleteReasonNote(''); } } }}>
        <AlertDialogTrigger asChild><Button variant="ghost" className="w-full rounded-xl h-12 text-destructive/60 hover:text-destructive hover:bg-destructive/10 text-sm"><Trash2 className="w-4 h-4 mr-2"/>Delete Account</Button></AlertDialogTrigger>
        <AlertDialogContent className="bg-card border-border max-h-[min(90dvh,44rem)] overflow-y-auto">
          <AlertDialogHeader>
            <AlertDialogTitle>Sorry to see you leave</AlertDialogTitle>
            <AlertDialogDescription>
              Before you go, what&apos;s the main reason you&apos;re deleting your account? This helps us improve.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2 py-1">
            {[
              { id: 'not_using', label: 'I don\'t use it enough' },
              { id: 'too_complicated', label: 'It feels too complicated' },
              { id: 'missing_features', label: 'Missing features I need' },
              { id: 'bugs', label: 'Bugs or performance issues' },
              { id: 'privacy', label: 'Privacy or data concerns' },
              { id: 'other', label: 'Something else' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setDeleteReason(opt.id)}
                className={`w-full rounded-xl border px-3 py-3 text-left text-sm transition-colors ${deleteReason === opt.id ? 'border-primary bg-primary/10 text-foreground' : 'border-border/60 bg-secondary/20 text-muted-foreground hover:bg-secondary/40'}`}
                aria-pressed={deleteReason === opt.id}
              >
                {opt.label}
              </button>
            ))}
            {deleteReason === 'other' && (
              <textarea
                value={deleteReasonNote}
                onChange={(e) => setDeleteReasonNote(e.target.value.slice(0, 300))}
                placeholder="Tell us a little more (optional)"
                className="mt-2 w-full rounded-xl border border-border/60 bg-secondary/20 px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
                rows={3}
              />
            )}
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-xl">Keep account</AlertDialogCancel>
            <Button
              type="button"
              className="rounded-xl bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={!deleteReason}
              onClick={() => { setDeleteReasonOpen(false); setDeleteConfirmOpen(true); }}
            >
              Continue
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={deleteConfirmOpen} onOpenChange={(open) => { if (!deletingAccount) { setDeleteConfirmOpen(open); if (!open) { setDeletePassword(''); setDeletePlayAck(false); } } }}>
        <AlertDialogContent className="bg-card border-border">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete account permanently?</AlertDialogTitle>
            <AlertDialogDescription>This will permanently delete your account and all data. This cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          {playBilling && (
            <div className="space-y-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-left text-xs leading-relaxed text-foreground">
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
                <div className="space-y-1">
                  <p className="font-semibold">Deleting this account does not cancel Google Play billing</p>
                  <p className="text-muted-foreground">An active Uttar Pro subscription is managed by Google Play and will keep renewing. Cancel it first in Google Play → Payments &amp; subscriptions → Subscriptions.</p>
                </div>
              </div>
              <Button type="button" variant="secondary" className="h-9 w-full rounded-xl text-xs" onClick={handleOpenPlaySubscriptions} disabled={deletingAccount}>
                Open Google Play subscriptions
              </Button>
              <label htmlFor="delete-account-play-ack" className="flex cursor-pointer items-start gap-2 text-foreground">
                <input
                  id="delete-account-play-ack"
                  type="checkbox"
                  checked={deletePlayAck}
                  onChange={(event) => setDeletePlayAck(event.target.checked)}
                  disabled={deletingAccount}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-amber-500"
                />
                <span>I understand my Google Play subscription is not cancelled by deleting my account.</span>
              </label>
            </div>
          )}
          {isPasswordAccount && (
            <div className="space-y-1.5">
              <label htmlFor="delete-account-password" className="text-xs font-medium text-foreground">Confirm your password</label>
              <input
                id="delete-account-password"
                type="password"
                autoComplete="current-password"
                value={deletePassword}
                onChange={(event) => setDeletePassword(event.target.value)}
                placeholder="Your password"
                disabled={deletingAccount}
                className="h-11 w-full rounded-xl border border-border bg-secondary/30 px-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-xl" disabled={deletingAccount}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="rounded-xl bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={handleDeleteAccount}
              disabled={deletingAccount || (isPasswordAccount && !deletePassword) || (playBilling && !deletePlayAck)}
            >
              Delete Forever
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <ProPaywallSheet
        open={paywallOpen}
        onClose={() => setPaywallOpen(false)}
        email={userData?.email || user?.email || ''}
        isPro={plan?.plan === 'pro'}
        proUntil={plan?.proUntil || null}
        daysLeft={plan?.daysLeft || 0}
      />

      {deletingAccount && (
        <div
          className="fixed inset-0 z-[200] flex flex-col items-center justify-center gap-4 bg-background/95 px-6 text-center backdrop-blur-sm"
          role="alertdialog"
          aria-modal="true"
          aria-label="Deleting your account"
          aria-busy="true"
        >
          <BrandLoader size="lg" />
          <div className="space-y-1">
            <p className="text-sm font-semibold text-foreground">Deleting your account…</p>
            <p className="text-xs text-muted-foreground">Please keep this screen open. This only takes a moment.</p>
          </div>
        </div>
      )}
    </div>
  );
}
