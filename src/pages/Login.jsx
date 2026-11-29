import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import Wallpaper from '@/components/layout/Wallpaper';
import BrandMark from '@/components/brand/BrandMark';
import GoogleSignInButton from '@/components/auth/GoogleSignInButton';
import { applyResolvedTheme } from '@/lib/theme';
import usePublicWallpaper from '@/hooks/usePublicWallpaper';
import { isNativeApp } from '@/lib/platform';

export default function Login() {
  const { authError } = useAuth();
  const native = isNativeApp();

  // Login is public: always alabaster. usePublicWallpaper restores the saved
  // wallpaper when this page unmounts, so the app still honours the preference.
  const activeTheme = usePublicWallpaper();

  React.useEffect(() => {
    applyResolvedTheme(activeTheme);
  }, [activeTheme]);

  return (
    <main className="relative flex h-dvh-screen flex-col overflow-hidden theme-alabaster bg-white">
      <Wallpaper />

      {!native && (
        <Link
          to="/"
          className="absolute left-[max(1rem,env(safe-area-inset-left))] top-[max(1rem,env(safe-area-inset-top))] z-20 inline-flex h-9 items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold text-neutral-500 transition-colors hover:bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
        >
          <ArrowLeft className="h-4 w-4" /> Back
        </Link>
      )}

      {/* A calm brand panel; the app screens now live on the landing page. */}
      <section className="relative z-10 flex min-h-0 flex-1 flex-col items-center justify-center px-6 pt-[calc(2.75rem+env(safe-area-inset-top))] text-center">
        <BrandMark className="h-16 w-16 rounded-[1.5rem] shadow-xl sm:h-20 sm:w-20" emblemClassName="w-2/3" />
        <h1 className="mt-5 text-3xl font-black tracking-tight text-neutral-900 sm:text-4xl">Uttar Fitness</h1>
        <p className="mt-1 text-sm text-neutral-500">Direct Your Greatness, Live Uttar</p>
        <p className="mt-3 hidden max-w-sm text-[13px] leading-relaxed text-neutral-500 sm:block">
          Follow a plan, log food and health, and ask Uttar AI anything — all in one calm space.
        </p>
      </section>

      {/* Solid footer: the button never overlaps the reel, on any viewport. */}
      <footer
        className="relative z-10 shrink-0 border-t border-neutral-200 bg-white px-4 pt-4"
        style={{ paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))' }}
      >
        <div className="mx-auto w-full max-w-sm space-y-2">
          {authError && (
            <div role="alert" className="rounded-2xl bg-destructive/10 px-4 py-2.5 text-center text-xs text-destructive">
              {authError}
            </div>
          )}
          <GoogleSignInButton variant="light" buttonClassName="h-14 rounded-full text-base shadow-md" />
          <p className="text-center text-[10px] text-neutral-500">
            By continuing you agree to our{' '}
            <Link to="/terms" className="rounded underline underline-offset-2 hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50">Terms</Link>
            {' & '}
            <Link to="/privacy" className="rounded underline underline-offset-2 hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50">Privacy Policy</Link>
          </p>
        </div>
      </footer>
    </main>
  );
}
