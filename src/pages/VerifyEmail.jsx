import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { Loader2, LogOut, MailCheck } from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import Wallpaper from '@/components/layout/Wallpaper';
import BrandMark from '@/components/brand/BrandMark';
import usePublicWallpaper from '@/hooks/usePublicWallpaper';
import { applyResolvedTheme } from '@/lib/theme';
import {
  emailAuthErrorMessage,
  needsEmailVerification,
  verificationResendSeconds,
} from '@/lib/emailAuth';

function lastSentKey(uid) {
  return `xfit-email-verification-sent-${uid}`;
}

function readLastSent(uid) {
  if (!uid) return 0;
  try {
    return Number(localStorage.getItem(lastSentKey(uid))) || 0;
  } catch {
    return 0;
  }
}

function writeLastSent(uid, timestamp) {
  if (!uid) return;
  try {
    if (timestamp) localStorage.setItem(lastSentKey(uid), String(timestamp));
    else localStorage.removeItem(lastSentKey(uid));
  } catch {
    /* Storage can be unavailable in private modes; the in-memory cooldown still works. */
  }
}

export default function VerifyEmail() {
  const { user, sendVerificationEmail, refreshEmailVerification, logout } = useAuth();
  const activeTheme = usePublicWallpaper();
  const email = user?.email || '';
  const uid = user?.uid || '';
  const [sending, setSending] = useState(false);
  const [checking, setChecking] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [info, setInfo] = useState('');
  const [sentAt, setSentAt] = useState(() => readLastSent(user?.uid));
  const [now, setNow] = useState(() => Date.now());
  const sendingRef = useRef(false);
  const checkingRef = useRef(false);

  useEffect(() => {
    applyResolvedTheme(activeTheme);
  }, [activeTheme]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const resendIn = verificationResendSeconds(sentAt, now);

  const sendEmail = useCallback(async (automatic = false) => {
    if (sendingRef.current || !uid) return;
    const previousSentAt = readLastSent(uid);
    if (automatic && verificationResendSeconds(previousSentAt, Date.now()) > 0) {
      setSentAt(previousSentAt);
      setInfo(`We already sent a verification link to ${email}. Open it to finish.`);
      return;
    }
    sendingRef.current = true;
    setSending(true);
    setError('');
    setNotice('');
    setInfo('');
    const stamp = Date.now();
    writeLastSent(uid, stamp);
    setSentAt(stamp);
    setNow(stamp);
    try {
      await sendVerificationEmail();
      setNotice(`Verification email sent to ${email}. Open the link in that email to finish.`);
    } catch (err) {
      console.error('Send verification email failed:', err?.code || err?.message || err);
      writeLastSent(uid, previousSentAt);
      setSentAt(previousSentAt);
      setError(emailAuthErrorMessage(err, 'verify'));
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }, [email, sendVerificationEmail, uid]);

  const checkVerification = useCallback(async (manual = false) => {
    if (checkingRef.current) return;
    checkingRef.current = true;
    if (manual) {
      setChecking(true);
      setError('');
      setInfo('');
    }
    try {
      const verified = await refreshEmailVerification();
      if (!verified && manual) {
        setInfo('This email is not verified yet. Open the link in your inbox, then tap the button again.');
      }
    } catch (err) {
      console.error('Verification check failed:', err?.code || err?.message || err);
      if (manual) setError(emailAuthErrorMessage(err, 'verify'));
    } finally {
      checkingRef.current = false;
      if (manual) setChecking(false);
    }
  }, [refreshEmailVerification]);

  const unverified = needsEmailVerification(user);

  // Send the first verification email as soon as a new/unverified account
  // lands here. A short localStorage cooldown avoids duplicate sends from
  // React StrictMode or quick reloads.
  useEffect(() => {
    if (!uid || !unverified) return undefined;
    const timer = window.setTimeout(() => { void sendEmail(true); }, 0);
    return () => window.clearTimeout(timer);
  }, [uid, unverified, sendEmail]);

  // Email links usually open in another tab. Check quietly when the person
  // returns, and poll while this page is visible so verification completes
  // without needing a manual refresh.
  useEffect(() => {
    if (!uid || !unverified) return undefined;
    const quietCheck = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void checkVerification(false);
      }
    };
    quietCheck();
    const timer = setInterval(quietCheck, 5000);
    window.addEventListener('focus', quietCheck);
    document.addEventListener('visibilitychange', quietCheck);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', quietCheck);
      document.removeEventListener('visibilitychange', quietCheck);
    };
  }, [uid, unverified, checkVerification]);

  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    setError('');
    try {
      await logout();
    } catch (err) {
      console.error('Sign out from verification failed:', err);
      setError("Couldn't sign out. Please try again.");
      setSigningOut(false);
    }
  };

  if (!unverified) return <Navigate to="/home" replace />;

  return (
    <main className="relative flex min-h-dvh-screen flex-col theme-alabaster bg-white">
      <Wallpaper />
      <section className="relative z-10 flex flex-1 items-center justify-center px-4 py-8 pt-[calc(2.5rem+var(--safe-top))]">
        <div className="w-full max-w-sm rounded-3xl border border-neutral-200 bg-white p-5 text-left shadow-[0_18px_50px_-28px_rgba(0,0,0,0.35)]">
          <div className="text-center">
            <BrandMark className="mx-auto h-11 w-11 rounded-2xl shadow-lg" emblemClassName="w-2/3" />
            <div className="mx-auto mt-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-neutral-100 text-neutral-800">
              <MailCheck className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="mt-3 text-xl font-bold tracking-tight text-neutral-900">Verify your email</h1>
            <p className="mt-2 text-xs leading-relaxed text-neutral-600">
              We need to confirm{' '}
              <span className="break-all font-semibold text-neutral-900">{email || 'your email address'}</span>{' '}
              belongs to you before your account is ready.
            </p>
          </div>

          <div className="mt-5 space-y-2.5">
            {sending && (
              <p role="status" className="rounded-xl bg-neutral-100 px-3 py-2.5 text-xs leading-relaxed text-neutral-700">
                Sending your verification email…
              </p>
            )}
            {notice && (
              <p role="status" className="rounded-xl bg-emerald-50 px-3 py-2.5 text-xs leading-relaxed text-emerald-800">
                {notice}
              </p>
            )}
            {info && (
              <p role="status" className="rounded-xl bg-amber-50 px-3 py-2.5 text-xs leading-relaxed text-amber-900">
                {info}
              </p>
            )}
            {error && (
              <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2.5 text-xs leading-relaxed text-destructive">
                {error}
              </p>
            )}

            <button
              type="button"
              onClick={() => void checkVerification(true)}
              disabled={checking}
              className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[hsl(var(--accent-solid))] px-5 text-sm font-semibold text-primary-foreground shadow-md shadow-black/10 transition-all hover:brightness-95 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 disabled:pointer-events-none disabled:opacity-60"
            >
              {checking && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {checking ? 'Checking…' : "I've verified my email"}
            </button>

            <button
              type="button"
              onClick={() => void sendEmail(false)}
              disabled={sending || resendIn > 0}
              className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-2xl border border-neutral-200 bg-white px-5 text-sm font-semibold text-neutral-700 shadow-sm transition-all hover:bg-neutral-50 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 disabled:pointer-events-none disabled:opacity-60"
            >
              {sending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {sending
                ? 'Sending…'
                : resendIn > 0
                  ? `Resend email in ${resendIn}s`
                  : 'Resend verification email'}
            </button>

            <p className="px-1 text-center text-[11px] leading-relaxed text-neutral-500">
              Open the link in your inbox. This page checks automatically when you come back. Check spam if you don&apos;t see it.
            </p>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-neutral-200 pt-4 text-[11px] text-neutral-500">
            <button
              type="button"
              onClick={() => void handleSignOut()}
              disabled={signingOut}
              className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg px-1 font-semibold text-neutral-600 underline-offset-2 transition-colors hover:text-neutral-900 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900/20 disabled:opacity-60"
            >
              {signingOut ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <LogOut className="h-3.5 w-3.5" aria-hidden="true" />}
              Use another account
            </button>
            <div className="flex items-center gap-3">
              <Link to="/terms" className="rounded underline underline-offset-2 hover:text-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50">Terms</Link>
              <Link to="/privacy" className="rounded underline underline-offset-2 hover:text-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50">Privacy</Link>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
