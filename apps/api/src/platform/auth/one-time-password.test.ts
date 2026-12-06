import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateOneTimePassword, ONE_TIME_PASSWORD_LENGTH } from './one-time-password.js';

test('a one-time password has the fixed length and no look-alike characters', () => {
  const password = generateOneTimePassword();
  assert.equal(password.length, ONE_TIME_PASSWORD_LENGTH);
  assert.match(password, /^[A-HJ-NP-Za-km-z2-9]+$/);
});

test('two passwords differ', () => {
  assert.notEqual(generateOneTimePassword(), generateOneTimePassword());
});
