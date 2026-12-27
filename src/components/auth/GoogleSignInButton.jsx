import { useEffect, useState } from 'react';
import { preloadAuth, useAuth } from '@/lib/AuthContext'
import { cn } from '@/lib/utils'
import GoogleIcon from './GoogleIcon'
import AgeGateDialog from './AgeGateDialog'
import { hasAgeConfirmation, saveAgeBracket } from '@/lib/ageGate'
import { isNativeApp } from '@/lib/platform'

const VARIANTS = {
  primary: 'bg-[hsl(var(--accent-solid))] text-primary-foreground hover:brightness-95 shadow-lg shadow-primary/20',
  outline: 'border border-border bg-card/60 text-foreground hover:bg-secondary/80',
  light: 'bg-white text-gray-800 shadow-sm hover:bg-gray-50',
}

/**
 * Google sign-in CTA shared by the landing page, the demo, and the login sheet.
 * A successful sign-in updates AuthContext, so the current public route can
 * redirect itself to the authenticated dashboard.
 *
 * Every entry point passes through the 13+ gate before the account is created.
 */
export default function GoogleSignInButton({
  className = '',
  buttonClassName = '',
  label = 'Continue with Google',
  variant = 'outline',
  onError,
}) {
  const { signInWithGoogle } = useAuth()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [ageGateOpen, setAgeGateOpen] = useState(false)

  // Load the Auth SDK before the tap so the browser's popup allowance stays
  // tied to the click event itself. Safe to call repeatedly (cached promise).
  useEffect(() => { preloadAuth().catch(() => {}); }, [])
  const warmAuth = () => { preloadAuth().catch(() => {}); }

  const doSignIn = async () => {
    if (loading) return
    setLoading(true)
    setError('')
    try {
      await signInWithGoogle()
    } catch (err) {
      // Closing the popup or account picker is a normal choice, not an error worth showing.
      if (
        err?.code === 'auth/popup-closed-by-user'
        || err?.code === 'auth/cancelled-popup-request'
        || /cancel(?:l)?ed/i.test(err?.message || '')
      ) {
        setLoading(false)
        return
      }
      const blocked = err?.code === 'auth/popup-blocked'
      const message = isNativeApp()
        ? "Couldn't sign in with Google. Check your connection, update Google Play services, and make sure a Google account is added in device Settings, then try again."
        : blocked
          ? "Your browser blocked the sign-in window. Allow pop-ups for this site, then tap Continue with Google again."
          : "Couldn't sign in. Please try again in a moment."
      if (blocked) console.warn('Google sign-in popup blocked:', err?.code)
      else console.error('Google sign-in failed:', err?.code || err?.message || err)
      setError(message)
      onError?.(message)
      setLoading(false)
    }
  }

  const handleClick = () => {
    if (loading || ageGateOpen) return
    if (!hasAgeConfirmation()) {
      setAgeGateOpen(true)
      return
    }
    void doSignIn()
  }

  // Called straight from the confirm button so the popup still has a user gesture.
  const handleAgeConfirm = (bracket) => {
    saveAgeBracket(bracket)
    setAgeGateOpen(false)
    void doSignIn()
  }

  return (
    <div className={cn('w-full', className)}>
      <button
        type="button"
        onClick={handleClick}
        onPointerEnter={warmAuth}
        onPointerDown={warmAuth}
        onTouchStart={warmAuth}
        onFocus={warmAuth}
        disabled={loading}
        className={cn(
          'inline-flex h-12 w-full items-center justify-center gap-3 rounded-2xl px-5 text-sm font-semibold transition-all active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 disabled:pointer-events-none disabled:opacity-60',
          VARIANTS[variant] ?? VARIANTS.outline,
          buttonClassName
        )}
      >
        {loading
          ? <span className="h-5 w-5 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden="true" />
          : <GoogleIcon />}
        {loading ? 'Signing in…' : label}
      </button>
      {error && (
        <p role="alert" className="mt-2 text-center text-xs text-destructive">{error}</p>
      )}
      {ageGateOpen && <AgeGateDialog onConfirm={handleAgeConfirm} onClose={() => setAgeGateOpen(false)} />}
    </div>
  )
}
