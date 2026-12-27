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
      return 'Too many attempts. Wait a few minutes and try again.';
    case 'auth/network-request-failed':
      return 'Check your internet connection and try again.';
    case 'auth/operation-not-allowed':
      return 'Email sign-in is not available right now. Use Google or try again later.';
    default:
      if (/timeout/i.test(error?.message || '')) {
        return 'That took too long. Check your connection and try again.';
      }
      return mode === 'signup'
        ? "Couldn't create your account. Please try again."
        : "Couldn't sign in. Please try again.";
  }
}
