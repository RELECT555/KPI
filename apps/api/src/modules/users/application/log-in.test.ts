import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { IdentityProvider, ProviderRegistry } from '../../../platform/auth/index.js';
import { brand, type UserId } from '../../../shared/ids/index.js';
import type { User } from '../domain/user.js';
import { makeLogIn } from './log-in.js';
import type { UserRepository } from './ports.js';

const id = brand<UserId>('00000000-0000-4000-8000-0000000000f1');

const user = (overrides: Partial<User> = {}): User => ({
  id,
  email: 'a@example.test',
  displayName: 'A',
  role: 'employee',
  isAdmin: false,
  departmentId: null,
  jobTitleId: null,
  authProvider: 'local',
  hasPassword: true,
  sessionEpoch: 4,
  deactivatedAt: null,
  version: 1,
  ...overrides,
});

const repo = (found: User | null): UserRepository => ({
  findById: async () => found,
  findLocalCredentials: async () => null,
  bumpSessionEpoch: async () => {},
});

function setup(identity: { provider: string; externalId: string; email: string } | null, found: User | null) {
  const provider: IdentityProvider = { id: 'local', kind: 'password', verify: async () => identity };
  const providers: ProviderRegistry = { list: () => [provider], get: (p) => (p === 'local' ? provider : undefined) };
  const issued: { userId: string; epoch: number }[] = [];
  const logIn = makeLogIn({
    providers,
    users: repo(found),
    sessions: { issue: async (claims) => (issued.push(claims), { token: 't', expiresAt: new Date(0) }) },
  });
  return { logIn, issued };
}

const credentials = { provider: 'local', email: 'A@Example.test', password: 'p' };

test('right credentials issue a session carrying the current epoch', async () => {
  const { logIn, issued } = setup({ provider: 'local', externalId: id, email: 'a@example.test' }, user());
  const res = await logIn(credentials);
  assert.ok(res.ok);
  assert.deepEqual(issued, [{ userId: id, epoch: 4 }]);
});

test('wrong credentials and an unknown provider are the same invalid_credentials', async () => {
  const wrong = await setup(null, user()).logIn(credentials);
  assert.ok(!wrong.ok);
  assert.equal(wrong.error, 'invalid_credentials');
  const other = await setup(null, user()).logIn({ ...credentials, provider: 'entra' });
  assert.ok(!other.ok);
  assert.equal(other.error, 'invalid_credentials');
});

test('a deactivated user cannot sign in: account_disabled, no session', async () => {
  const { logIn, issued } = setup({ provider: 'local', externalId: id, email: 'a@example.test' }, user({ deactivatedAt: new Date() }));
  const res = await logIn(credentials);
  assert.ok(!res.ok);
  assert.equal(res.error, 'account_disabled');
  assert.deepEqual(issued, []);
});

test('a verified identity without a user row is invalid_credentials (sign-in never provisions)', async () => {
  const res = await setup({ provider: 'local', externalId: id, email: 'a@example.test' }, null).logIn(credentials);
  assert.ok(!res.ok);
  assert.equal(res.error, 'invalid_credentials');
});
