import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import { Home, Dumbbell, BarChart2, Trophy, Sparkles } from 'lucide-react';
import { motion } from 'framer-motion';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useAuth } from '@/lib/AuthContext';
import Wallpaper from './Wallpaper';
import InstallBanner from '@/components/shared/InstallBanner';
import UttarAILauncher, { preloadUttarAI } from '@/components/ai/UttarAILauncher';
import { UttarAIProvider, normalizeAIPrefill } from '@/components/ai/UttarAIContext';
import BrandMark, { BrandEmblem } from '@/components/brand/BrandMark';
import { applyResolvedTheme, getThemeMode, resolveTheme, THEME_KEY } from '@/lib/theme';
import { applyAccent, getAccent, ACCENT_KEY } from '@/lib/accent';
import useAutoTheme from '@/hooks/useAutoTheme';
import { useSocialEnabled } from '@/lib/socialConfig';
import { PageTour, tourStepsForPathname } from '@/components/home/GuidedTour';
import { describeLocation } from '@/lib/appNavigation';
import { hapticImpactLight } from '@/lib/nativeApp';
import { detectThreeButtonNav } from '@/lib/navMode';

// Profile opens from the Home avatar instead of a tab. Rank is opt-in so
// people who ignore the leaderboard never see a button they don't use.
const BASE_NAV_ITEMS = [
  { path: '/home',      icon: Home,           label: 'Home'     },
  { path: '/workouts',  icon: Dumbbell,       label: 'Workouts' },
  { path: '/insights',  icon: BarChart2,      label: 'Insights' },
];

export default function AppLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, userData } = useAuth();
  // Kill switch (config/social): missing/off hides Rank entirely, even for
  // opted-in users, without affecting any other tab.
  const socialEnabled = useSocialEnabled(user?.uid);
  const navItems = useMemo(() => (userData?.leaderboard_opt_in === true && socialEnabled)
    ? [...BASE_NAV_ITEMS, { path: '/ranks', icon: Trophy, label: 'Rank' }]
    : BASE_NAV_ITEMS, [userData?.leaderboard_opt_in, socialEnabled]);
  const queryClient = useQueryClient();
  const [aiOpen, setAiOpen] = useState(false);
  const [aiPrefill, setAiPrefill] = useState(null);
  const openAI = useCallback((prefill) => {
    setAiPrefill(normalizeAIPrefill(prefill));
    setAiOpen(true);
  }, []);
  const onAIOpenChange = useCallback((next) => {
    setAiOpen(next);
    if (!next) {
      setAiPrefill(null);
      // Return-to-paywall handoff: if the Pro paywall's "show me around"
      // opened the coach, signal Profile to reopen the paywall on close
      // (freshness window enforced by the listener; flag consumed there).
      try {
        const at = Number(sessionStorage.getItem('xfit_paywall_return') || 0);
        if (at && Date.now() - at < 10 * 60 * 1000) {
          window.dispatchEvent(new CustomEvent('xfit:reopen-paywall'));
        }
      } catch { /* ignore */ }
    }
  }, []);

  // Pages outside the AI provider (e.g. the Profile sheet) can open the
  // coach by dispatching this event with { detail: { prefill } }.
  useEffect(() => {
    const onOpenAI = (event) => openAI(event.detail?.prefill || null);
    window.addEventListener('xfit:open-ai', onOpenAI);
    return () => window.removeEventListener('xfit:open-ai', onOpenAI);
  }, [openAI]);


  // Long-press the Uttar AI icon to tour the current tab. On pages without
  // tour stops, open Uttar AI with a contextual "explain this screen" ask.
  const [helpSteps, setHelpSteps] = useState(null);
  // Guided "show me around" tours can be launched from anywhere (e.g. the
  // Pro paywall) by dispatching xfit:show-tour with { detail: { steps } }.
  useEffect(() => {
    const onShowTour = (event) => {
      const steps = event.detail?.steps;
      if (Array.isArray(steps) && steps.length) setHelpSteps(steps);
    };
    window.addEventListener('xfit:show-tour', onShowTour);
    return () => window.removeEventListener('xfit:show-tour', onShowTour);
  }, []);

  // Closing a tour that was launched with a pending paywall return (the
  // Pro features tour) navigates back to Profile, whose mount effect then
  // reopens the paywall.
  const closeHelpTour = useCallback(() => {
    setHelpSteps(null);
    try {
      const at = Number(sessionStorage.getItem('xfit_paywall_return') || 0);
      if (at && Date.now() - at < 10 * 60 * 1000) navigate('/profile');
    } catch { /* ignore */ }
  }, [navigate]);
  // Solid bottom strip only on 3-button navigation phones; gesture
  // phones and iOS keep their clean transparent bar area.
  const [threeButtonNav, setThreeButtonNav] = useState(false);
  useEffect(() => {
    let cancelled = false;
    detectThreeButtonNav().then((v) => { if (!cancelled) setThreeButtonNav(v); }).catch(() => {});
    return () => { cancelled = true; };
  }, []);

  // Keep scheduled local reminders (workout/meal) current while the app
  // is used: recompute on mount and whenever the app returns to focus.
  useEffect(() => {
    if (!user?.uid) return undefined;
    const refresh = () => {
      void import('@/lib/localReminders')
        .then((m) => m.refreshReminderSchedule(user.uid))
        .catch(() => {});
    };
    refresh();
    const onVisible = () => { if (document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', refresh);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', refresh);
    };
  }, [user?.uid]);

  // Hide the floating tab bar while the software keyboard is up: with
  // adjustResize the fixed nav would otherwise ride on top of the keys.
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return undefined;
    const onResize = () => setKeyboardOpen(vv.height < window.innerHeight * 0.75);
    vv.addEventListener('resize', onResize);
    return () => vv.removeEventListener('resize', onResize);
  }, []);
  const longPressRef = useRef({ timer: null, fired: false });
  const handleHelp = useCallback(() => {
    const steps = tourStepsForPathname(location.pathname);
    if (steps) {
      setHelpSteps(steps);
      return;
    }
    const screen = describeLocation(location.pathname, location.search) || 'this screen';
    openAI({ prompt: `I'm on ${screen}. Explain what I can do here and what to try first.`, mode: 'chat' });
  }, [location.pathname, location.search, openAI]);
  const startAiLongPress = useCallback(() => {
    longPressRef.current.fired = false;
    window.clearTimeout(longPressRef.current.timer);
    longPressRef.current.timer = window.setTimeout(() => {
      longPressRef.current.fired = true;
      try { navigator.vibrate?.(12); } catch {}
      handleHelp();
    }, 520);
  }, [handleHelp]);
  const cancelAiLongPress = useCallback(() => {
    window.clearTimeout(longPressRef.current.timer);
    longPressRef.current.timer = null;
  }, []);
  const handleAiClick = useCallback(() => {
    if (longPressRef.current.fired) {
      longPressRef.current.fired = false;
      return;
    }
    setAiOpen(true);
  }, []);

  const isPathActive = (path) => location.pathname === path || (path !== '/' && location.pathname.startsWith(`${path}/`));
  // Short tactile cue on tab switch (native haptic on Android, no-op on web).
  const tabHaptic = () => {
    try { navigator.vibrate?.([0, 26, 7, 16]); } catch { /* ignore */ }
    void hapticImpactLight();
  };
  const activeTab = navItems.find((item) => isPathActive(item.path))?.label ?? 'Home';

  // Auto mode only schedules work when it is the saved preference.
  useAutoTheme();

  // Warm the Uttar AI chunk during idle time after mount. Hover/focus
  // preload cannot help a touch tap, and parsing the lazy chunk on the
  // tap itself made the first AI open visibly lag on low-end phones.
  useEffect(() => {
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(() => preloadUttarAI(), { timeout: 2_500 });
      return () => window.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(preloadUttarAI, 2_000);
    return () => window.clearTimeout(timer);
  }, []);

  // Completed workouts are queued locally when the network is unavailable.
  // Flush them on launch, when the browser comes back online, and periodically
  // while the app stays open (signal in a gym basement comes and goes).
  useEffect(() => {
    if (!user?.uid) return;
    let cancelled = false;
    let syncing = false;
    const sync = async () => {
      if (cancelled || syncing || navigator.onLine === false) return;
      syncing = true;
      try {
        const { flushWorkoutLogQueue } = await import('@/lib/workoutLogQueue');
        const count = await flushWorkoutLogQueue(user.uid);
        if (cancelled || count === 0) return;
        toast.success(`${count} offline workout${count === 1 ? '' : 's'} synced`);
        queryClient.invalidateQueries({ queryKey: ['workout-logs', user.uid] });
      } catch (error) {
        console.warn('Could not sync offline workouts yet; will retry.', error);
      } finally {
        syncing = false;
      }
    };
    sync();
    window.addEventListener('online', sync);
    const timer = window.setInterval(sync, 60_000);
    return () => {
      cancelled = true;
      window.removeEventListener('online', sync);
      window.clearInterval(timer);
    };
  }, [user?.uid, queryClient]);

  useEffect(() => {
    // Apply the saved mode on mount and when another tab changes it. Auto is
    // resolved to one of the two static wallpapers; useAutoTheme owns the timer
    // that re-resolves it at the next 7am/7pm boundary.
    const sync = () => {
      applyResolvedTheme(resolveTheme(getThemeMode()));
      applyAccent(getAccent());
    };
    sync();
    const onStorage = (event) => {
      if (!event.key || event.key === THEME_KEY || event.key === ACCENT_KEY) sync();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // Support the old /ai deep link by opening the pop-up on Home instead of
  // sending people to a now-removed tab. A new navigation gets a new location
  // key, so this opens the panel during render and then clears the one-shot
  // navigation state in an effect.
  const [prevLocationKey, setPrevLocationKey] = useState(location.key);
  if (location.key !== prevLocationKey) {
    setPrevLocationKey(location.key);
    if (location.state?.openAI) setAiOpen(true);
  }
  useEffect(() => {
    if (!location.state?.openAI) return;
    navigate(location.pathname + location.search, { replace: true, state: null });
  }, [location.state, location.pathname, location.search, navigate]);

  // The pill stays monochrome; only the active tab picks up the chosen accent.
  const renderMobileNav = ({ path, icon: Icon, label }) => {
    const isActive = isPathActive(path);
    return (
      <Link key={path} to={path}
        onClick={tabHaptic}
        aria-current={isActive ? 'page' : undefined}
        data-active={isActive ? 'true' : undefined}
        data-tour-nav={path}
        className="nav-tab">
        {isActive && (
          <motion.span
            layoutId="activeNavMobile"
            className="absolute inset-0 rounded-full bg-primary/15"
            transition={{ type: 'spring', stiffness: 420, damping: 34 }}
            aria-hidden="true"
          />
        )}
        <Icon fill={isActive ? 'currentColor' : 'none'} strokeWidth={isActive ? 1.9 : 2} aria-hidden="true" className="relative z-10" />
        <span className="relative z-10">{label}</span>
      </Link>
    );
  };

  // The coach lives in the app chrome on every tab: the sidebar logo on desktop
  // and the detached accent circle on mobile. Full-screen sessions such as
  // /player/* and /run render outside this layout.
  // No opaque background on the root: the fixed wallpaper paints at -z-10,
  // behind all page content, with the html element supplying the fallback colour.
  return (
    <div className="min-h-dvh-screen">
      <Wallpaper />
      {/* Solid strips behind the system bars so they read as one themed
          bar (Google-app style) instead of transparent over the wallpaper.
          Content already pads by --safe-top/--safe-bottom; sheets (z-80+)
          paint over these. */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-0 z-[70] bg-background" style={{ height: 'var(--safe-top)' }} />
      {threeButtonNav && <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 bottom-0 z-40 bg-background" style={{ height: 'var(--safe-bottom)' }} />}
      <InstallBanner />
      <UttarAILauncher open={aiOpen} onOpenChange={onAIOpenChange} activeTab={activeTab} aiActive={aiOpen} prefill={aiPrefill} />
      {helpSteps && <PageTour steps={helpSteps} onClose={closeHelpTour} />}
      {/* Desktop sidebar */}
      <nav aria-label="Main navigation" className="hidden md:flex fixed left-[max(1rem,var(--safe-left))] top-[max(1rem,var(--safe-top))] bottom-[max(1rem,var(--safe-bottom))] w-[76px] flex-col items-center gap-2 overflow-y-auto scrollbar-none rounded-[28px] border border-border/40 bg-card/55 px-2 py-4 shadow-[0_20px_60px_-38px_rgba(0,0,0,0.75)] backdrop-blur-xl z-50">
        <button
          type="button"
          onClick={handleAiClick}
          onPointerEnter={preloadUttarAI}
          onFocus={preloadUttarAI}
          onPointerDown={startAiLongPress}
          onPointerUp={cancelAiLongPress}
          onPointerLeave={cancelAiLongPress}
          onPointerCancel={cancelAiLongPress}
          onContextMenu={(e) => e.preventDefault()}
          aria-label="Open Uttar AI coach (hold to show me around)"
          aria-haspopup="dialog"
          data-active={aiOpen ? 'true' : undefined}
          data-active-tab={activeTab}
          data-tour-nav="ai"
          title="Ask Uttar AI (hold to show me around)"
          className="ai-logo group relative mb-2 flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-primary/30 bg-primary/10 outline-none transition-all hover:bg-primary/20 active:scale-95 focus-visible:ring-2 focus-visible:ring-primary/50"
        >
          <BrandMark className="relative h-11 w-11 rounded-2xl shadow-lg transition-transform duration-300 group-hover:scale-105" emblemClassName="w-7" />
          <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-md ring-2 ring-[hsl(var(--brand-tile))]">
            <Sparkles className="h-2.5 w-2.5" />
          </span>
        </button>
        {navItems.map(({ path, icon: Icon, label }) => {
          const isActive = isPathActive(path);
          return (
            <Link key={path} to={path}
              onClick={tabHaptic}
              aria-current={isActive ? 'page' : undefined}
              data-tour-nav={path}
              className={`relative flex min-h-[58px] w-full flex-col items-center justify-center gap-1 rounded-2xl border p-2 transition-all ${isActive ? 'border-primary/35 bg-primary/15 text-accent-ink shadow-sm' : 'border-border/50 bg-secondary/45 text-muted-foreground hover:border-primary/30 hover:bg-secondary/70 hover:text-foreground'}`}>
              {isActive && <motion.div layoutId="activeNav" className="absolute inset-0 rounded-2xl bg-primary/10" />}
              <Icon className="w-[18px] h-[18px] relative z-10" />
              <span className="text-[10px] font-semibold relative z-10 leading-tight text-center">{label}</span>
            </Link>
          );
        })}
      </nav>

      {/* Main content */}
      <main className="overflow-x-clip pt-[var(--safe-top)] pb-[calc(5.5rem+var(--safe-bottom))] md:pb-0 md:pl-[calc(7rem+var(--safe-left))]">
        <UttarAIProvider onOpen={openAI}>
          <Outlet />
        </UttarAIProvider>
      </main>

      {/* Floating split navigation: a frosted capsule for the four main tabs
          and a detached accent circle for Uttar AI, above the home bar. */}
      <nav aria-label="Main navigation" className={`fixed bottom-[calc(var(--safe-bottom)+8px)] left-[max(1rem,var(--safe-left))] right-[max(1rem,var(--safe-right))] z-50 flex items-center gap-[11px] transition-all duration-200 md:hidden ${keyboardOpen ? 'pointer-events-none opacity-0' : ''}`} style={{ transform: keyboardOpen ? 'translateY(160%)' : 'translateZ(0)', backfaceVisibility: 'hidden' }}>
        <div className="nav-pill">
          {navItems.map(renderMobileNav)}
        </div>
        <button
          type="button"
          onClick={handleAiClick}
          onPointerEnter={preloadUttarAI}
          onFocus={preloadUttarAI}
          onPointerDown={startAiLongPress}
          onPointerUp={cancelAiLongPress}
          onPointerLeave={cancelAiLongPress}
          onPointerCancel={cancelAiLongPress}
          onContextMenu={(e) => e.preventDefault()}
          aria-label="Open Uttar AI coach (hold to show me around)"
          aria-haspopup="dialog"
          data-tour-nav="ai"
          data-active={aiOpen ? 'true' : undefined}
          data-active-tab={activeTab}
          className="nav-ai-action"
        >
          <BrandEmblem className="nav-ai-emblem w-8" />
        </button>
      </nav>
    </div>
  );
}
