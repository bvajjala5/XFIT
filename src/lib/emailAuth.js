// Shared helpers for the email/password sign-in fallback. Keeping validation
// and Firebase error copy in one place makes the native and web login screens
// behave the same and keeps password rules testable without a browser.

export function normalizeEmail(value) {
  return String(value ?? '').trim().toLowerCase();
}

export function validateEmail(value) {
  const email = normalizeEmail(value);
  if (!email) return 'Enter your email address.';
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    return 'Enter a valid email address.';
  }
  return '';
}

export function validateNewPassword(value) {
  if (!value) return 'Enter a password.';
  if (String(value).length < 6) return 'Use a password with at least 6 characters.';
  return '';
}

/** Firebase email/password accounts stay unverified until the inbox link is opened. */
export function needsEmailVerification(user) {
  return Boolean(user && user.emailVerified === false);
}

// A sign-out or account switch may finish while Firebase reloads the user.
export async function reloadCurrentUser({ auth, reload }) {
  const current = auth.currentUser;
  if (!current) return null;
  await reload(current);
  return auth.currentUser === current ? current : null;
}

export const VERIFICATION_RESEND_COOLDOWN_MS = 60 * 1000;

/** Whole seconds before another verification email can be sent. */
export function verificationResendSeconds(
  sentAt,
  now = Date.now(),
  cooldownMs = VERIFICATION_RESEND_COOLDOWN_MS,
) {
  const timestamp = Number(sentAt);
  if (!Number.isFinite(timestamp) || timestamp <= 0) return 0;
  const remainingMs = cooldownMs - (now - timestamp);
  if (remainingMs <= 0) return 0;
  return Math.max(1, Math.ceil(remainingMs / 1000));
}

export function emailAuthErrorMessage(error, mode = 'signin') {
  const code = error?.code || '';
  switch (code) {
    case 'auth/missing-email':
    case 'auth/invalid-email':
      return 'Enter a valid email address.';
    case 'auth/missing-password':
      return 'Enter your password.';
    case 'auth/weak-password':
    case 'auth/invalid-password':
    case 'auth/password-does-not-meet-requirements':
      return 'Use a password with at least 6 characters.';
    case 'auth/wrong-password':
    case 'auth/user-not-found':
    case 'auth/invalid-credential':
    case 'auth/invalid-login-credentials':
      return 'Incorrect email or password. If you signed up with Google, use Google sign-in instead.';
    case 'auth/email-already-in-use':
      return 'An account already exists for this email. Try signing in, or use Google sign-in if you created it with Google.';
    case 'auth/user-disabled':
      return 'This account has been disabled.';
    case 'auth/too-many-requests':
      return mode === 'verify'
        ? 'Too many email requests. Wait a few minutes and try again.'
        : 'Too many attempts. Wait a few minutes and try again.';
    case 'auth/network-request-failed':
      return 'Check your internet connection and try again.';
    case 'auth/operation-not-allowed':
      return 'Email sign-in is not available right now. Use Google or try again later.';
    default:
      if (/timeout/i.test(error?.message || '')) {
        return 'That took too long. Check your connection and try again.';
      }
      if (mode === 'verify') return "Couldn't send the verification email. Please try again.";
      return mode === 'signup'
        ? "Couldn't create your account. Please try again."
        : "Couldn't sign in. Please try again.";
  }
}
