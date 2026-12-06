import assert from 'node:assert/strict';
import { test } from 'node:test';
import { brand, type UserId } from '../../shared/ids/index.js';
import { createSessionTokens } from './session-token.js';

const secret = 'test-secret-test-secret-test-secret-123';
const userId = brand<UserId>('00000000-0000-4000-8000-000000000001');

function at(ms: number) {
  let now = ms;
  return { clock: { now: () => new Date(now) }, set: (v: number) => (now = v) };
}

test('a token verifies and carries the user and epoch', async () => {
  const { clock } = at(1_800_000_000_000);
  const tokens = createSessionTokens({ secret, ttlSeconds: 60, clock });
  const { token, expiresAt } = await tokens.issue({ userId, epoch: 3 });

  const claims = await tokens.verify(token);
  assert.equal(claims?.userId, userId);
  assert.equal(claims?.epoch, 3);
  assert.equal(claims?.expiresAt.getTime(), expiresAt.getTime());
});

test('an expired token is not a session', async () => {
  const t = at(1_800_000_000_000);
  const tokens = createSessionTokens({ secret, ttlSeconds: 60, clock: t.clock });
  const { token } = await tokens.issue({ userId, epoch: 1 });

  t.set(1_800_000_000_000 + 61_000);
  assert.equal(await tokens.verify(token), null);
});

test('a token signed with another secret or garbage is not a session', async () => {
  const { clock } = at(1_800_000_000_000);
  const a = createSessionTokens({ secret, ttlSeconds: 60, clock });
  const b = createSessionTokens({ secret: `${secret}-other`, ttlSeconds: 60, clock });
  const { token } = await a.issue({ userId, epoch: 1 });

  assert.equal(await b.verify(token), null);
  assert.equal(await a.verify('not-a-jwt'), null);
});
