import test from 'node:test';
import assert from 'node:assert/strict';
import {
  emailAuthErrorMessage,
  normalizeEmail,
  validateEmail,
  validateNewPassword,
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
