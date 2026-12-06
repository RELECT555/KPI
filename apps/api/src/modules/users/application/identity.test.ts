import assert from 'node:assert/strict';
import { test } from 'node:test';
import { brand, type UserId } from '../../../shared/ids/index.js';
import { makeAuthIdentity, makeReadViewerAccount } from './identity.js';
import type { UserRepository } from './ports.js';
import type { User } from '../domain/user.js';

const id = brand<UserId>('00000000-0000-4000-8000-0000000000f5');
const base: User = {
  id,
  email: 'x@example.test',
  displayName: 'X',
  role: 'manager',
  isAdmin: false,
  departmentId: null,
  jobTitleId: null,
  authProvider: 'local',
  hasPassword: true,
  sessionEpoch: 2,
  deactivatedAt: null,
  version: 1,
};

function repo(found: User | null, seen: string[] = []): UserRepository {
  return {
    findById: async () => found,
    findLocalCredentials: async (email) => (seen.push(email), found ? { id, passwordHash: 'h' } : null),
    bumpSessionEpoch: async () => {},
  };
}

test('AuthIdentityPort: credentials are looked up by the NORMALIZED email', async () => {
  const seen: string[] = [];
  const identity = makeAuthIdentity({ users: repo(base, seen) });
  assert.deepEqual(await identity.findLocalCredentials('  X@Example.TEST '), { userId: id, passwordHash: 'h' });
  assert.deepEqual(seen, ['x@example.test']);
});

test('AuthIdentityPort: the session user carries the epoch and the deactivation flag', async () => {
  const active = await makeAuthIdentity({ users: repo(base) }).findSessionUser(id);
  assert.deepEqual(active, { id, sessionEpoch: 2, deactivated: false });
  const off = await makeAuthIdentity({ users: repo({ ...base, deactivatedAt: new Date() }) }).findSessionUser(id);
  assert.equal(off?.deactivated, true);
  assert.equal(await makeAuthIdentity({ users: repo(null) }).findSessionUser(id), null);
});

test('ReadViewerAccount exposes role, admin flag, department and deactivation', async () => {
  const account = await makeReadViewerAccount({ users: repo({ ...base, isAdmin: true }) }).find(id);
  assert.deepEqual(account, { id, role: 'manager', isAdmin: true, departmentId: null, deactivated: false });
  assert.equal(await makeReadViewerAccount({ users: repo(null) }).find(id), null);
});
