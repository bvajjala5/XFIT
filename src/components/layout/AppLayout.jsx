import { useCallback, useEffect, useState } from 'react';
import { Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import { Home, Dumbbell, User, BarChart2, Sparkles } from 'lucide-react';
import { motion } from 'framer-motion';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useAuth } from '@/lib/AuthContext';
import Wallpaper from './Wallpaper';
import InstallBanner from '@/components/shared/InstallBanner';
import UttarAILauncher, { preloadUttarAI } from '@/components/ai/UttarAILauncher';
import { UttarAIProvider } from '@/components/ai/UttarAIContext';
import BrandMark, { BrandEmblem } from '@/components/brand/BrandMark';
import { applyResolvedTheme, getThemeMode, resolveTheme, THEME_KEY } from '@/lib/theme';
import { applyAccent, getAccent, ACCENT_KEY } from '@/lib/accent';
import useAutoTheme from '@/hooks/useAutoTheme';

// Shared order for both shells. The mobile dock inserts the AI action in the
// middle slot, so the five tabs read Home · Workouts · AI · Insights · Profile.
const navItems = [
  { path: '/home',      icon: Home,           label: 'Home'     },
  { path: '/workouts',  icon: Dumbbell,       label: 'Workouts' },
  { path: '/insights',  icon: BarChart2,      label: 'Insights' },
  { path: '/profile',   icon: User,           label: 'Profile'  },
];

export default function AppLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [aiOpen, setAiOpen] = useState(false);
  const openAI = useCallback(() => setAiOpen(true), []);

  // Auto mode only schedules work when it is the saved preference.
  useAutoTheme();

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
        ['workout-logs', 'workout-logs-stats', 'workout-logs-profile'].forEach((key) => {
          queryClient.invalidateQueries({ queryKey: [key, user.uid] });
        });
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

  // Standard tabs carry no chip, border or background: the active state is a
  // filled icon plus high-contrast bold label, exactly like a native fitness app.
  const renderMobileNav = ({ path, icon: Icon, label }) => {
    const isActive = location.pathname === path || (path !== '/' && location.pathname.startsWith(path));
    return (
      <Link key={path} to={path}
        aria-current={isActive ? 'page' : undefined}
        className="flex min-w-0 flex-col items-center justify-center gap-1 px-1 py-2 transition-colors active:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[hsl(var(--nav-active))]">
        <Icon fill={isActive ? 'currentColor' : 'none'} strokeWidth={isActive ? 1.75 : 2}
          className={`h-6 w-6 shrink-0 transition-colors ${isActive ? 'text-[hsl(var(--nav-active))]' : 'text-[hsl(var(--nav-inactive))]'}`} />
        <span className={`w-full truncate text-center text-[11px] leading-4 transition-colors ${isActive ? 'font-semibold text-[hsl(var(--nav-active))]' : 'font-medium text-[hsl(var(--nav-inactive))]'}`}>{label}</span>
      </Link>
    );
  };

  // The coach lives in the app chrome on every tab: the sidebar logo on desktop
  // and the centre slot of the mobile dock. Full-screen sessions such as
  // /player/* and /run render outside this layout.
  // No opaque background on the root: the fixed wallpaper paints at -z-10,
  // behind all page content, with the html element supplying the fallback colour.
  return (
    <div className="min-h-dvh-screen">
      <Wallpaper />
      <InstallBanner />
      <UttarAILauncher open={aiOpen} onOpenChange={setAiOpen} />
      {/* Desktop sidebar */}
      <nav aria-label="Main navigation" className="hidden md:flex fixed left-[max(1rem,env(safe-area-inset-left))] top-[max(1rem,env(safe-area-inset-top))] bottom-[max(1rem,env(safe-area-inset-bottom))] w-[76px] flex-col items-center gap-2 overflow-y-auto scrollbar-none rounded-[28px] border border-border/40 bg-card/55 px-2 py-4 shadow-[0_20px_60px_-38px_rgba(0,0,0,0.75)] backdrop-blur-xl z-50">
        <button
          type="button"
          onClick={() => setAiOpen(true)}
          onPointerEnter={preloadUttarAI}
          onFocus={preloadUttarAI}
          aria-label="Open Uttar AI coach"
          aria-haspopup="dialog"
          title="Ask Uttar AI"
          className="ai-logo group relative mb-2 flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-primary/30 bg-primary/10 outline-none transition-all hover:bg-primary/20 active:scale-95 focus-visible:ring-2 focus-visible:ring-primary/50"
        >
          <BrandMark className="relative h-11 w-11 rounded-2xl shadow-lg transition-transform duration-300 group-hover:scale-105" emblemClassName="w-7" />
          <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-md ring-2 ring-[hsl(var(--brand-tile))]">
            <Sparkles className="h-2.5 w-2.5" />
          </span>
        </button>
        {navItems.map(({ path, icon: Icon, label }) => {
          const isActive = location.pathname === path || (path !== '/' && location.pathname.startsWith(path));
          return (
            <Link key={path} to={path}
              aria-current={isActive ? 'page' : undefined}
              className={`relative flex min-h-[58px] w-full flex-col items-center justify-center gap-1 rounded-2xl border p-2 transition-all ${isActive ? 'border-primary/35 bg-primary/15 text-primary shadow-sm' : 'border-border/50 bg-secondary/45 text-muted-foreground hover:border-primary/30 hover:bg-secondary/70 hover:text-foreground'}`}>
              {isActive && <motion.div layoutId="activeNav" className="absolute inset-0 rounded-2xl bg-primary/10" />}
              <Icon className="w-[18px] h-[18px] relative z-10" />
              <span className="text-[10px] font-semibold relative z-10 leading-tight text-center">{label}</span>
            </Link>
          );
        })}
      </nav>

      {/* Main content */}
      <main className="pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-0 md:pl-[calc(7rem+env(safe-area-inset-left))]">
        <UttarAIProvider onOpen={openAI}>
          <Outlet />
        </UttarAIProvider>
      </main>

      {/* Mobile bottom dock: edge to edge, flush with the bottom, and extended
          through the home-indicator inset. Five equal tabs with the coach in the
          middle so the primary action always sits under the thumb. */}
      <nav aria-label="Main navigation" className="fixed inset-x-0 bottom-0 z-50 grid grid-cols-5 border-t border-t-[hsl(var(--nav-border))] bg-[hsl(var(--nav-surface))] pb-[env(safe-area-inset-bottom)] md:hidden">
        {renderMobileNav(navItems[0])}
        {renderMobileNav(navItems[1])}
        <button
          type="button"
          onClick={() => setAiOpen(true)}
          onPointerEnter={preloadUttarAI}
          onFocus={preloadUttarAI}
          aria-label="Open Uttar AI coach"
          aria-haspopup="dialog"
          className="ai-logo flex min-w-0 flex-col items-center justify-center gap-1 px-1 py-2 outline-none transition-opacity active:opacity-75 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[hsl(var(--nav-active))]"
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[hsl(var(--nav-action))] transition-transform duration-200 active:scale-95">
            <BrandEmblem className="nav-ai-emblem w-8" />
          </span>
          <span className="w-full truncate text-center text-[11px] font-medium leading-4 text-[hsl(var(--nav-inactive))]">AI</span>
        </button>
        {renderMobileNav(navItems[2])}
        {renderMobileNav(navItems[3])}
      </nav>
    </div>
  );
}
