import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hashInviteToken, newInviteToken } from './invite-token.js';

test('a token is 32 random bytes in base64url: 43 characters', () => {
  const token = newInviteToken();
  assert.match(token, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(Buffer.from(token, 'base64url').length, 32);
});

test('two tokens differ', () => {
  assert.notEqual(newInviteToken(), newInviteToken());
});

test('the hash is 64 hex characters and deterministic', () => {
  const token = newInviteToken();
  assert.match(hashInviteToken(token), /^[0-9a-f]{64}$/);
  assert.equal(hashInviteToken(token), hashInviteToken(token));
  assert.notEqual(hashInviteToken(token), hashInviteToken(newInviteToken()));
});
