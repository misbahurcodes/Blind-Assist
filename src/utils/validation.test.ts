import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampSpeechSpeed,
  clampSpeechVolume,
  isValidHttpUrl,
  validateForgotPasswordForm,
  validateLoginForm,
  validateSignupForm,
} from './validation';

test('validateLoginForm catches missing and malformed inputs', () => {
  const empty = validateLoginForm('', '');
  assert.equal(empty.valid, false);
  assert.ok(empty.errors.email);
  assert.ok(empty.errors.password);

  const badEmail = validateLoginForm('not-an-email', 'secret123');
  assert.equal(badEmail.valid, false);
  assert.ok(badEmail.errors.email);

  const ok = validateLoginForm('alex@example.com', 'secret123');
  assert.equal(ok.valid, true);
});

test('validateSignupForm enforces password strength and confirmation match', () => {
  const mismatch = validateSignupForm('Alex Rivera', 'alex@example.com', 'Secure123', 'Secure124');
  assert.equal(mismatch.valid, false);
  assert.ok(mismatch.errors.confirmPassword);

  const weak = validateSignupForm('Alex Rivera', 'alex@example.com', 'abcdefgh', 'abcdefgh');
  assert.equal(weak.valid, false);
  assert.ok(weak.errors.password);

  const ok = validateSignupForm('Alex Rivera', 'alex@example.com', 'Secure123', 'Secure123');
  assert.equal(ok.valid, true);
});

test('validateForgotPasswordForm checks valid email', () => {
  assert.equal(validateForgotPasswordForm('bad').valid, false);
  assert.equal(validateForgotPasswordForm('alex@example.com').valid, true);
});

test('clampSpeechSpeed and clampSpeechVolume enforce safe ranges', () => {
  assert.equal(clampSpeechSpeed(0.1), 0.5);
  assert.equal(clampSpeechSpeed(3.2), 2.0);
  assert.equal(clampSpeechSpeed(1.24), 1.2);

  assert.equal(clampSpeechVolume(-1), 0);
  assert.equal(clampSpeechVolume(1.7), 1);
  assert.equal(clampSpeechVolume(0.75), 0.75);
});

test('isValidHttpUrl accepts http/https and rejects javascript/data URLs', () => {
  assert.equal(isValidHttpUrl('https://modern-helper-m6t0w.firebaseapp.com'), true);
  assert.equal(isValidHttpUrl('http://localhost:3000'), true);
  assert.equal(isValidHttpUrl('javascript:alert(1)'), false);
  assert.equal(isValidHttpUrl('data:text/html,hi'), false);
});
