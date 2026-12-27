import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Mail } from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import Wallpaper from '@/components/layout/Wallpaper';
import BrandMark from '@/components/brand/BrandMark';
import GoogleSignInButton from '@/components/auth/GoogleSignInButton';
import EmailAuthForm from '@/components/auth/EmailAuthForm';
import AppShowreel from '@/components/auth/AppShowreel';
import { applyResolvedTheme } from '@/lib/theme';
import usePublicWallpaper from '@/hooks/usePublicWallpaper';
import { isNativeApp } from '@/lib/platform';
import { readIOSInstallContext } from '@/lib/iosInstall';

export default function Login() {
  const { authError, clearAuthError } = useAuth();
  const [emailMode, setEmailMode] = React.useState(false);
  const native = isNativeApp();
  const iosContext = readIOSInstallContext();
  const showIOSBrowserTip = !native && iosContext.isIOS && !iosContext.isSafari;

  // Login is public: always alabaster. usePublicWallpaper restores the saved
  // wallpaper when this page unmounts, so the app still honours the preference.
  const activeTheme = usePublicWallpaper();

  React.useEffect(() => {
    applyResolvedTheme(activeTheme);
  }, [activeTheme]);

  const openEmailSignIn = () => {
    clearAuthError();
    setEmailMode(true);
  };

  return (
    <main className="relative flex min-h-dvh-screen flex-col theme-alabaster bg-white">
      <Wallpaper />

      {!native && (
        <Link
          to="/"
          className="absolute left-[max(1rem,env(safe-area-inset-left))] top-[max(1rem,var(--safe-top))] z-20 inline-flex h-9 items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold text-neutral-500 transition-colors hover:bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
        >
          <ArrowLeft className="h-4 w-4" /> Back
        </Link>
      )}

      {/* Compact version of the original landing screen previews, swapped for
          the email form when someone needs a non-Google sign-in. */}
      <section
        className={emailMode
          ? 'relative z-10 flex flex-1 flex-col items-center justify-center gap-4 px-4 pb-4 pt-[calc(2.5rem+var(--safe-top))] text-center'
          : 'relative z-10 flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-2 pt-[calc(2.5rem+var(--safe-top))] text-center'}
      >
        <div className="shrink-0">
          <BrandMark className="mx-auto h-11 w-11 rounded-2xl shadow-lg sm:h-12 sm:w-12" emblemClassName="w-2/3" />
          <h1 className="mt-2 text-xl font-black tracking-tight text-neutral-900 sm:text-2xl">Uttar Fitness</h1>
          <p className="text-xs text-neutral-500">Direct Your Greatness, Live Uttar</p>
        </div>
        {emailMode ? <EmailAuthForm /> : <AppShowreel compact />}
      </section>

      {/* Solid footer: the button never overlaps the reel or the form. */}
      <footer
        className="relative z-10 shrink-0 border-t border-neutral-200 bg-white px-4 pt-4"
        style={{ paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))' }}
      >
        <div className="mx-auto w-full max-w-sm space-y-2">
          {showIOSBrowserTip && (
            <div role="status" className="rounded-2xl border border-amber-300/70 bg-amber-50 px-4 py-2.5 text-left text-[11px] leading-relaxed text-amber-900">
              {iosContext.inAppBrowser ? (
                <><span className="font-semibold">Opening from Instagram or TikTok?</span> Tap ••• in the top corner, choose <span className="font-semibold">Open in Safari</span>, then sign in here.</>
              ) : (
                <><span className="font-semibold">On iPhone?</span> Open this page in Safari for the most reliable Google sign-in.</>
              )}
            </div>
          )}
          {authError && (
            <div role="alert" className="rounded-2xl bg-destructive/10 px-4 py-2.5 text-center text-xs text-destructive">
              {authError}
            </div>
          )}
          {emailMode ? (
            <GoogleSignInButton
              label="Continue with Google"
              variant="light"
              buttonClassName="h-12 rounded-full text-sm shadow-sm"
            />
          ) : (
            <>
              <GoogleSignInButton variant="light" buttonClassName="h-14 rounded-full text-base shadow-md" />
              <button
                type="button"
                onClick={openEmailSignIn}
                className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full border border-neutral-200 bg-white px-5 text-sm font-semibold text-neutral-700 shadow-sm transition-all hover:bg-neutral-50 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
              >
                <Mail className="h-4 w-4" aria-hidden="true" />
                Use email &amp; password
              </button>
            </>
          )}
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
