import assert from 'node:assert/strict';
import { test } from 'node:test';
import { brand, type UserId } from '../../../shared/ids/index.js';
import { INVITE_TTL_MS, isPending, type Invite } from './invite.js';

const now = new Date('2026-12-07T10:00:00Z');

const invite = (patch: Partial<Invite> = {}): Invite => ({
  id: 'i1',
  userId: brand<UserId>('u1'),
  departmentId: null,
  tokenSealed: null,
  grantsAdmin: false,
  createdBy: null,
  createdAt: new Date(now.getTime() - 1000),
  expiresAt: new Date(now.getTime() + 1000),
  usedAt: null,
  revokedAt: null,
  ...patch,
});

test('the lifetime of an invitation is seven days', () => {
  assert.equal(INVITE_TTL_MS, 604_800_000);
});

test('a fresh invitation is pending', () => {
  assert.equal(isPending(invite(), now), true);
});

test('a used invitation is not pending', () => {
  assert.equal(isPending(invite({ usedAt: now }), now), false);
});

test('a revoked invitation is not pending', () => {
  assert.equal(isPending(invite({ revokedAt: now }), now), false);
});

test('an invitation expiring exactly now or earlier is not pending', () => {
  assert.equal(isPending(invite({ expiresAt: now }), now), false);
  assert.equal(isPending(invite({ expiresAt: new Date(now.getTime() - 1) }), now), false);
});
