import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  allow,
  denyAll,
  fixedClock,
  idem,
  memoryIdempotency,
  passthroughTx,
  recordingRecorder,
  viewerIn,
} from '../../../platform/extensions/testing/index.js';
import { USER_MANAGE } from '../../departments/ports/index.js';
import { makeResetUserPassword, type ResetUserPasswordDeps } from './reset-user-password.js';
import { countingPasswords, employee, fakeAccountRepository, userId } from './repository-fake.js';

const admin = viewerIn(null, { isAdmin: true });

function setup(overrides: Partial<ResetUserPasswordDeps> = {}) {
  const hashes: string[] = [];
  const recorder = recordingRecorder();
  const deps: ResetUserPasswordDeps = {
    accounts: fakeAccountRepository({
      lockAnyDepartment: async (id) => employee(3, { id }),
      setPasswordHash: async (id, hash) => (hashes.push(hash), employee(3, { id, version: 2 })),
    }),
    passwords: countingPasswords(),
    checker: allow(USER_MANAGE),
    recorder,
    idempotency: memoryIdempotency(),
    runInTx: passthroughTx,
    clock: fixedClock(),
    ...overrides,
  };
  return { reset: makeResetUserPassword(deps), hashes, recorder };
}

test('a new password is shown once; only its hash is stored; the history holds a fact, not a secret', async () => {
  const { reset, hashes, recorder } = setup();
  const res = await reset(admin, userId(3), idem());
  assert.ok(res.ok);
  assert.equal(res.value.oneTimePassword, 'plain-1');
  assert.deepEqual(hashes, ['hash-1']);
  assert.deepEqual(recorder.changes[0]?.delta, { passwordReset: [false, true] });
  assert.ok(!JSON.stringify(recorder.changes).includes('plain-1'));
});

test('INV-6: a replay changes nothing and does not show the password again', async () => {
  const { reset, hashes } = setup();
  await reset(admin, userId(3), idem());
  const again = await reset(admin, userId(3), idem());
  assert.ok(again.ok);
  assert.equal(again.value.oneTimePassword, null);
  assert.equal(hashes.length, 1);
});

test('an unknown user is user.not_found; a non-local account has no password here', async () => {
  const missing = await setup({ accounts: fakeAccountRepository({ lockAnyDepartment: async () => null }) }).reset(admin, userId(9), idem());
  assert.ok(!missing.ok);
  assert.equal(missing.error.code, 'user.not_found');

  const entra = setup({ accounts: fakeAccountRepository({ lockAnyDepartment: async (id) => employee(3, { id, authProvider: 'entra' }) }) });
  const res = await entra.reset(admin, userId(3), idem());
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'validation.invalid');
});

test('without user.manage: access.forbidden', async () => {
  const res = await setup({ checker: denyAll }).reset(admin, userId(3), idem());
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'access.forbidden');
});
