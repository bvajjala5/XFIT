import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Sparkles, CalendarDays, Utensils, TrendingUp, Check } from 'lucide-react'
import { useAuth } from '@/lib/AuthContext';
import { motion } from 'framer-motion';
import Wallpaper from '@/components/layout/Wallpaper';
import BrandMark from '@/components/brand/BrandMark';
import GoogleSignInButton from '@/components/auth/GoogleSignInButton';
import { applyResolvedTheme } from '@/lib/theme';
import usePublicWallpaper from '@/hooks/usePublicWallpaper';
import { isNativeApp } from '@/lib/platform';

const FEATURES = [
  { icon: Sparkles, label: 'Uttar AI coach' },
  { icon: CalendarDays, label: 'Weekly plans' },
  { icon: Utensils, label: 'Food & health logs' },
  { icon: TrendingUp, label: 'Progress insights' },
];

const PROMISES = ['Free to use', 'No ads', 'Private by default'];

export default function Login() {
  const { authError } = useAuth();
  const native = isNativeApp();

  // Login is public: always alabaster. usePublicWallpaper restores the saved
  // wallpaper when this page unmounts, so the app still honours the preference.
  const activeTheme = usePublicWallpaper();
  const isDark = activeTheme === 'cosmic';
  const tone = (dark, light) => (isDark ? dark : light);

  // Apply the wallpaper class to <html> so Wallpaper picks it up.
  React.useEffect(() => {
    applyResolvedTheme(activeTheme);
  }, [activeTheme]);

  return (
    <main className={`min-h-dvh-screen flex flex-col relative overflow-x-hidden overflow-y-auto theme-${activeTheme}`}>

      {/* Static, fixed-position wallpaper */}
      <Wallpaper />

      {!native && (
        <Link to="/" className="absolute left-[max(1rem,env(safe-area-inset-left))] top-[max(1rem,env(safe-area-inset-top))] z-20 inline-flex h-10 items-center gap-1.5 rounded-xl px-3 text-sm font-medium transition-colors hover:bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
          style={{ color: tone('#94a3b8', '#78716c') }}>
          <ArrowLeft className="h-4 w-4" /> Back
        </Link>
      )}

      {/* Top section */}
      <div className="relative z-10 flex flex-1 flex-col items-center justify-center px-4 pb-6 pt-[calc(2rem+env(safe-area-inset-top))] sm:px-6 sm:pt-[calc(3.5rem+env(safe-area-inset-top))]">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}
          className="relative w-full max-w-sm space-y-4 text-center">

          <div className="flex justify-center">
            <BrandMark className="h-16 w-16 rounded-[1.5rem] shadow-2xl sm:h-20 sm:w-20 sm:rounded-[1.75rem]" emblemClassName="w-2/3" />
          </div>

          <div className="space-y-1.5">
            <p className="text-[10px] font-bold uppercase tracking-[0.2em]" style={{ color: tone('#a8b3c4', '#8a7f76') }}>
              Your fitness, all in one place
            </p>
            <h1 className="text-3xl font-black tracking-tight text-balance sm:text-4xl" style={{ color: tone('#f8fafc', '#1c1917') }}>Uttar Fitness</h1>
            <p className="text-sm" style={{ color: tone('#94a3b8', '#78716c') }}>Direct Your Greatness, Live Uttar</p>
            <p className="mx-auto max-w-[20rem] text-[13px] leading-relaxed max-sm:hidden" style={{ color: tone('#94a3b8', '#78716c') }}>
              Follow a plan, log food and health, and ask Uttar AI anything — all in one calm space.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2 text-left">
            {FEATURES.map(({ icon: Icon, label }) => (
              <div key={label}
                className="flex min-w-0 items-center gap-2.5 rounded-2xl border px-3 py-2.5 shadow-sm"
                style={{
                  borderColor: tone('rgba(255,255,255,0.12)', 'rgba(0,0,0,0.08)'),
                  background: tone('rgba(255,255,255,0.05)', 'rgba(255,255,255,0.62)'),
                }}
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl"
                  style={{ background: tone('rgba(255,255,255,0.08)', 'rgba(0,0,0,0.04)'), color: tone('#dbe4f0', '#3f3f46') }}>
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="truncate text-[11px] font-semibold leading-tight" style={{ color: tone('#cbd5e1', '#57534e') }}>{label}</span>
              </div>
            ))}
          </div>
        </motion.div>
      </div>

      {/* Bottom sheet */}
      <motion.div initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, delay: 0.1 }}
        className="relative z-10 space-y-4 rounded-t-3xl pt-6"
        style={{
          background: tone('rgba(10,10,25,0.92)', 'rgba(255,255,255,0.9)'),
          borderTop: `1px solid ${tone('rgba(255,255,255,0.08)', 'rgba(0,0,0,0.08)')}`,
          paddingLeft: 'max(1.5rem, env(safe-area-inset-left))',
          paddingRight: 'max(1.5rem, env(safe-area-inset-right))',
          paddingBottom: 'max(2rem, env(safe-area-inset-bottom))',
          backdropFilter: 'blur(24px)',
        }}>

        <div className="text-center">
          <h2 className="text-xl font-bold" style={{ color: tone('#f8fafc', '#1c1917') }}>Ready when you are</h2>
          <p className="mt-1 text-sm" style={{ color: tone('#94a3b8', '#78716c') }}>Sign in to start your journey — it&rsquo;s free.</p>
        </div>

        <div className="hidden flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] font-medium sm:flex" style={{ color: tone('#94a3b8', '#78716c') }}>
          {PROMISES.map((promise) => (
            <span key={promise} className="inline-flex items-center gap-1">
              <Check className="h-3 w-3" aria-hidden="true" /> {promise}
            </span>
          ))}
        </div>

        {authError && <div role="alert" className="bg-destructive/10 text-destructive text-sm rounded-2xl px-4 py-3 text-center">{authError}</div>}

        <GoogleSignInButton variant="light" className="h-14 text-base shadow-md hover:shadow-lg" />

        {!native && (
          <div className="space-y-1.5">
            <Link to="/demo" className="flex h-12 items-center justify-center gap-2 rounded-2xl border text-sm font-semibold shadow-sm transition-colors hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
              style={{ borderColor: tone('rgba(255,255,255,0.18)', 'rgba(0,0,0,0.16)'), color: tone('#e2e8f0', '#44403c'), background: tone('rgba(255,255,255,0.06)', 'rgba(255,255,255,0.75)') }}>
              Explore the demo first
            </Link>
            <p className="text-center text-[11px]" style={{ color: tone('#94a3b8', '#78716c') }}>
              No account needed, nothing saved
            </p>
          </div>
        )}

        <p className="text-center text-xs" style={{ color: tone('#94a3b8', '#78716c') }}>
          By continuing you agree to our{' '}
          <Link to="/terms" className="underline underline-offset-2 rounded hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50">Terms</Link>
          {' & '}
          <Link to="/privacy" className="underline underline-offset-2 rounded hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50">Privacy Policy</Link>
        </p>
      </motion.div>
    </main>
  );
}
