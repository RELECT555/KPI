import assert from 'node:assert/strict';
import { test } from 'node:test';
import { brand, type UserId } from '../../../shared/ids/index.js';
import type { UserRepository } from './ports.js';
import { makeSignOut } from './sign-out.js';

const id = brand<UserId>('00000000-0000-4000-8000-0000000000f2');

function setup() {
  const bumped: string[] = [];
  const users: UserRepository = {
    findById: async () => null,
    findLocalCredentials: async () => null,
    bumpSessionEpoch: async (u) => void bumped.push(u),
  };
  return { signOut: makeSignOut({ users }), bumped };
}

test('a plain sign-out touches nothing: the token is stateless', async () => {
  const { signOut, bumped } = setup();
  await signOut(id, { everywhere: false });
  assert.deepEqual(bumped, []);
});

test('sign out everywhere bumps the session epoch of the viewer only', async () => {
  const { signOut, bumped } = setup();
  await signOut(id, { everywhere: true });
  assert.deepEqual(bumped, [id]);
});
