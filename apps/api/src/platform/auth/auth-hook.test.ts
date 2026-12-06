import { test } from 'node:test';
import assert from 'node:assert/strict';
import { brand, type UserId } from '../../shared/ids/index.js';
import { createServer } from '../http/server.js';
import { makeAuthenticate, requireViewer } from './auth-hook.js';
import type { SessionUser } from './ports.js';
import { createSessionTokens } from './session-token.js';

const id = brand<UserId>('00000000-0000-4000-8000-000000000001');
let now = new Date('2026-12-01T10:00:00Z');
const clock = { now: () => now };
const tokens = createSessionTokens({ secret: 'test-secret-test-secret-test-secret!', ttlSeconds: 3600, clock });

async function app(user: SessionUser | null) {
  const server = createServer();
  server.decorateRequest('viewer', null);
  const authenticate = makeAuthenticate({
    tokens,
    identity: { findLocalCredentials: async () => null, findSessionUser: async () => user },
  });
  server.get('/me', { onRequest: [authenticate] }, async (req) => ({ id: requireViewer(req).id }));
  return server;
}

const active: SessionUser = { id, sessionEpoch: 2, deactivated: false };
const call = async (user: SessionUser | null, authorization?: string) =>
  (await app(user)).inject({ method: 'GET', url: '/me', headers: authorization ? { authorization } : {} });

test('a valid token puts the branded user id on the request', async () => {
  now = new Date('2026-12-01T10:00:00Z');
  const { token } = await tokens.issue({ userId: id, epoch: 2 });
  const res = await call(active, `Bearer ${token}`);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.json(), { id });
});

test('no token, a foreign signature, an expired token → 401 auth.required', async () => {
  now = new Date('2026-12-01T10:00:00Z');
  const foreign = createSessionTokens({ secret: 'another-secret-another-secret-12345', ttlSeconds: 3600, clock });
  const { token: forged } = await foreign.issue({ userId: id, epoch: 2 });
  const { token: old } = await tokens.issue({ userId: id, epoch: 2 });
  now = new Date('2026-12-01T12:00:00Z');

  for (const header of [undefined, `Bearer ${forged}`, `Bearer ${old}`]) {
    const res = await call(active, header);
    assert.equal(res.statusCode, 401, String(header));
    assert.equal(res.json().code, 'auth.required');
  }
});

test('"sign out everywhere": a token from an older epoch → 401 on the next request', async () => {
  now = new Date('2026-12-01T10:00:00Z');
  const { token } = await tokens.issue({ userId: id, epoch: 1 });
  const res = await call(active, `Bearer ${token}`);
  assert.equal(res.statusCode, 401);
});

test('a deactivated user → 403 auth.account_disabled on the next request', async () => {
  now = new Date('2026-12-01T10:00:00Z');
  const { token } = await tokens.issue({ userId: id, epoch: 2 });
  const res = await call({ ...active, deactivated: true }, `Bearer ${token}`);
  assert.equal(res.statusCode, 403);
  assert.equal(res.json().code, 'auth.account_disabled');
});

test('a disabled provider is never constructed, so its secret is never read', async () => {
  const { buildProviderRegistry } = await import('./providers.js');
  assert.throws(() => buildProviderRegistry(['corporate-sso'], { findLocalCredentials: async () => null, findSessionUser: async () => null }));
  const registry = buildProviderRegistry(['local'], { findLocalCredentials: async () => null, findSessionUser: async () => null });
  assert.deepEqual(registry.list().map((p) => p.id), ['local']);
});
