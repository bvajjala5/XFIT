import { useState } from 'react';
import { ArrowLeft, Eye, EyeOff, Lock, Mail, User } from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import { hasAgeConfirmation, saveAgeBracket } from '@/lib/ageGate';
import {
  emailAuthErrorMessage,
  validateEmail,
  validateNewPassword,
} from '@/lib/emailAuth';
import { cn } from '@/lib/utils';
import AgeGateDialog from './AgeGateDialog';

const FIELD_CLASS = 'h-12 w-full rounded-xl border border-neutral-200 bg-neutral-50/80 pl-10 pr-4 text-base text-neutral-900 outline-none transition placeholder:text-neutral-400 focus:border-neutral-400 focus:bg-white focus:ring-2 focus:ring-neutral-900/10 disabled:opacity-60';
const LABEL_CLASS = 'mb-1.5 block text-xs font-medium text-neutral-700';

function Field({ id, label, icon: Icon, className = '', ...props }) {
  return (
    <div>
      <label htmlFor={id} className={LABEL_CLASS}>{label}</label>
      <div className="relative">
        <Icon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" aria-hidden="true" />
        <input id={id} className={cn(FIELD_CLASS, className)} {...props} />
      </div>
    </div>
  );
}

/**
 * Email/password fallback for the Login screen. A Samsung account is not a
 * Google account, so people without Google on the device can still create or
 * open an account here. New accounts still pass the 13+ check first.
 */
export default function EmailAuthForm({ className = '' }) {
  const { signInWithEmail, signUpWithEmail, sendPasswordReset } = useAuth();
  const [mode, setMode] = useState('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [ageGateOpen, setAgeGateOpen] = useState(false);

  const changeMode = (next) => {
    setMode(next);
    setError('');
    setNotice('');
    setPassword('');
    setShowPassword(false);
  };

  const validate = () => {
    if (mode === 'reset') return validateEmail(email);
    const emailError = validateEmail(email);
    if (emailError) return emailError;
    if (mode === 'signup') return validateNewPassword(password);
    if (!password) return 'Enter your password.';
    return '';
  };

  const submit = async (ageConfirmed = false) => {
    if (busy) return;
    const validation = validate();
    if (validation) {
      setError(validation);
      setNotice('');
      return;
    }
    if (mode === 'signup' && !ageConfirmed && !hasAgeConfirmation()) {
      setAgeGateOpen(true);
      return;
    }
    setBusy(mode);
    setError('');
    setNotice('');
    try {
      if (mode === 'signin') {
        await signInWithEmail(email, password);
      } else if (mode === 'signup') {
        await signUpWithEmail(email, password, name);
      } else {
        try {
          await sendPasswordReset(email);
        } catch (err) {
          // Do not reveal whether an email has an account.
          if (err?.code !== 'auth/user-not-found') throw err;
        }
        setNotice('If an account exists for that email, we sent a password reset link. Check your inbox and spam folder.');
      }
    } catch (err) {
      console.error(`Email ${mode} failed:`, err?.code || err?.message || err);
      setError(emailAuthErrorMessage(err, mode));
    } finally {
      setBusy('');
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    void submit(false);
  };

  const handleAgeConfirm = (bracket) => {
    saveAgeBracket(bracket);
    setAgeGateOpen(false);
    void submit(true);
  };

  const submitLabel = mode === 'signin' ? 'Signing in…' : mode === 'signup' ? 'Creating account…' : 'Sending…';
  const idleLabel = mode === 'signin' ? 'Sign in' : mode === 'signup' ? 'Create account' : 'Send reset link';

  return (
    <div className={cn('w-full max-w-sm rounded-3xl border border-neutral-200 bg-white p-4 text-left shadow-[0_18px_50px_-28px_rgba(0,0,0,0.35)]', className)}>
      {mode === 'reset' ? (
        <button
          type="button"
          onClick={() => changeMode('signin')}
          className="mb-3 inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-1 text-xs font-semibold text-neutral-600 transition-colors hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900/20"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to sign in
        </button>
      ) : (
        <div role="group" aria-label="Email account action" className="mb-4 grid grid-cols-2 gap-1 rounded-2xl bg-neutral-100 p-1">
          {[
            ['signin', 'Sign in'],
            ['signup', 'Create account'],
          ].map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={mode === value}
              onClick={() => changeMode(value)}
              className={cn(
                'min-h-[40px] rounded-xl px-3 text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900/20',
                mode === value ? 'bg-white text-neutral-900 shadow-sm' : 'text-neutral-500 hover:text-neutral-800',
              )}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-3">
        {mode === 'reset' && (
          <p className="text-xs leading-relaxed text-neutral-500">
            Enter your account email and we&apos;ll send a link to choose a new password.
          </p>
        )}

        {mode === 'signup' && (
          <Field
            id="email-auth-name"
            label="Name (optional)"
            icon={User}
            type="text"
            name="name"
            autoComplete="name"
            maxLength={80}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Your name"
            disabled={Boolean(busy)}
          />
        )}

        <Field
          id="email-auth-email"
          label="Email"
          icon={Mail}
          type="email"
          name="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="you@example.com"
          disabled={Boolean(busy)}
        />

        {mode !== 'reset' && (
          <div>
            <label htmlFor="email-auth-password" className={LABEL_CLASS}>Password</label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" aria-hidden="true" />
              <input
                id="email-auth-password"
                type={showPassword ? 'text' : 'password'}
                name="password"
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                minLength={mode === 'signup' ? 6 : undefined}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder={mode === 'signup' ? 'At least 6 characters' : 'Your password'}
                disabled={Boolean(busy)}
                className={cn(FIELD_CLASS, 'pr-12')}
              />
              <button
                type="button"
                onClick={() => setShowPassword((visible) => !visible)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-xl text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900/20"
              >
                {showPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
              </button>
            </div>
            {mode === 'signin' && (
              <div className="mt-1.5 flex justify-end">
                <button
                  type="button"
                  onClick={() => changeMode('reset')}
                  disabled={Boolean(busy)}
                  className="min-h-[32px] rounded-lg px-1 text-xs font-semibold text-neutral-600 underline-offset-2 transition-colors hover:text-neutral-900 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900/20 disabled:opacity-60"
                >
                  Forgot password?
                </button>
              </div>
            )}
          </div>
        )}

        {mode === 'signup' && (
          <p className="text-[11px] leading-relaxed text-neutral-500">
            We&apos;ll send a verification link to this address. You&apos;ll confirm it before your account is ready.
          </p>
        )}

        {error && (
          <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2.5 text-xs leading-relaxed text-destructive">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="rounded-xl bg-emerald-50 px-3 py-2.5 text-xs leading-relaxed text-emerald-800">
            {notice}
          </p>
        )}

        <button
          type="submit"
          disabled={Boolean(busy)}
          className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[hsl(var(--accent-solid))] px-5 text-sm font-semibold text-primary-foreground shadow-md shadow-black/10 transition-all hover:brightness-95 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 disabled:pointer-events-none disabled:opacity-60"
        >
          {busy && <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden="true" />}
          {busy ? submitLabel : idleLabel}
        </button>
      </form>

      {ageGateOpen && <AgeGateDialog onConfirm={handleAgeConfirm} onClose={() => setAgeGateOpen(false)} />}
    </div>
  );
}
