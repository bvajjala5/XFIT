import test from 'node:test';
import assert from 'node:assert/strict';
import {
  emailAuthErrorMessage,
  needsEmailVerification,
  normalizeEmail,
  reloadCurrentUser,
  validateEmail,
  validateNewPassword,
  verificationResendSeconds,
} from './emailAuth.js';

test('normalizeEmail trims and lowercases', () => {
  assert.equal(normalizeEmail('  Friend@Example.COM '), 'friend@example.com');
  assert.equal(normalizeEmail(null), '');
});

test('validateEmail accepts normal addresses and rejects bad ones', () => {
  assert.equal(validateEmail(''), 'Enter your email address.');
  assert.equal(validateEmail('friend@'), 'Enter a valid email address.');
  assert.equal(validateEmail('friend@example'), 'Enter a valid email address.');
  assert.equal(validateEmail('friend@example.com'), '');
  assert.equal(validateEmail('  friend@example.co.in '), '');
});

test('validateNewPassword requires six characters', () => {
  assert.equal(validateNewPassword(''), 'Enter a password.');
  assert.equal(validateNewPassword('12345'), 'Use a password with at least 6 characters.');
  assert.equal(validateNewPassword('123456'), '');
});

test('emailAuthErrorMessage maps common Firebase codes', () => {
  assert.match(emailAuthErrorMessage({ code: 'auth/invalid-credential' }), /Incorrect email or password/);
  assert.match(emailAuthErrorMessage({ code: 'auth/email-already-in-use' }, 'signup'), /already exists/);
  assert.match(emailAuthErrorMessage({ code: 'auth/network-request-failed' }), /internet connection/);
  assert.match(emailAuthErrorMessage({ code: 'auth/too-many-requests' }), /Too many attempts/);
  assert.match(emailAuthErrorMessage({ code: 'auth/operation-not-allowed' }), /not available/);
  assert.equal(emailAuthErrorMessage({ message: 'Timeout: email-signin' }), 'That took too long. Check your connection and try again.');
  assert.equal(emailAuthErrorMessage({}, 'signup'), "Couldn't create your account. Please try again.");
  assert.equal(emailAuthErrorMessage({}), "Couldn't sign in. Please try again.");
});

test('needsEmailVerification gates only explicit unverified users', () => {
  assert.equal(needsEmailVerification(null), false);
  assert.equal(needsEmailVerification({}), false);
  assert.equal(needsEmailVerification({ emailVerified: true }), false);
  assert.equal(needsEmailVerification({ emailVerified: false }), true);
  assert.equal(needsEmailVerification({ emailVerified: false, isOfflineStub: true }), true);
});

test('verificationResendSeconds reports the remaining cooldown', () => {
  const now = 1_800_000_000_000;
  assert.equal(verificationResendSeconds(0, now), 0);
  assert.equal(verificationResendSeconds(now - 15_000, now), 45);
  assert.equal(verificationResendSeconds(now - 60_000, now), 0);
  assert.equal(verificationResendSeconds(now + 5_000, now), 65);
  assert.equal(verificationResendSeconds('bad', now), 0);
});

test('emailAuthErrorMessage has verification-specific copy', () => {
  assert.match(emailAuthErrorMessage({ code: 'auth/too-many-requests' }, 'verify'), /Too many email requests/);
  assert.equal(emailAuthErrorMessage({}, 'verify'), "Couldn't send the verification email. Please try again.");
});

test('verification ignores stale reloads after sign-out or account switch', async () => {
  const original = { uid: 'old', emailVerified: false };
  const auth = { currentUser: original };
  const reload = async (u) => { u.emailVerified = true; };
  assert.equal(await reloadCurrentUser({ auth, reload }), original);
  for (const next of [null, { uid: 'other' }]) {
    auth.currentUser = original;
    assert.equal(await reloadCurrentUser({ auth, reload: async () => { auth.currentUser = next; } }), null);
  }
  auth.currentUser = null;
  assert.equal(await reloadCurrentUser({ auth, reload: () => assert.fail() }), null);
});
