import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  allow,
  counterIds,
  DEPARTMENT_A,
  denyAll,
  fixedClock,
  idem,
  memoryIdempotency,
  passthroughTx,
  recordingRecorder,
  viewerIn,
} from '../../../platform/extensions/testing/index.js';
import { USER_MANAGE } from '../../departments/ports/index.js';
import { makeCreateUser, type CreateUserDeps, type CreateUserInput } from './create-user.js';
import { countingPasswords, employee, fakeAccountRepository, jobTitleId } from './repository-fake.js';

const admin = viewerIn(null, { isAdmin: true });
const input: CreateUserInput = {
  email: '  New.Person@Example.test ',
  displayName: ' New Person ',
  role: 'employee',
  isAdmin: false,
  departmentId: DEPARTMENT_A,
  jobTitleId: jobTitleId(1),
};

function setup(overrides: Partial<CreateUserDeps> = {}) {
  const inserted: unknown[] = [];
  const recorder = recordingRecorder();
  const passwords = countingPasswords();
  const deps: CreateUserDeps = {
    accounts: fakeAccountRepository({
      insert: async (a) => (inserted.push(a), { kind: 'created', user: employee(7, { id: a.id, email: a.email, displayName: a.displayName }) }),
      lockAnyDepartment: async (id) => employee(7, { id }),
    }),
    departments: { find: async (id) => ({ id, name: 'Demo' }) },
    jobTitles: { find: async (d, id) => ({ id, departmentId: d, name: 'Разработчик' }) },
    passwords,
    checker: allow(USER_MANAGE),
    recorder,
    idempotency: memoryIdempotency(),
    runInTx: passthroughTx,
    clock: fixedClock(),
    ids: counterIds(),
    ...overrides,
  };
  return { create: makeCreateUser(deps), inserted, recorder, passwords };
}

test('creates the account: normalized, only the hash stored, the password returned once, history without secrets', async () => {
  const { create, inserted, recorder } = setup();
  const res = await create(admin, input, idem());
  assert.ok(res.ok);
  assert.equal(res.value.oneTimePassword, 'plain-1');
  assert.deepEqual(inserted, [
    {
      id: '10000000-0000-4000-8000-000000000001',
      email: 'new.person@example.test',
      displayName: 'New Person',
      role: 'employee',
      isAdmin: false,
      departmentId: DEPARTMENT_A,
      jobTitleId: jobTitleId(1),
      passwordHash: 'hash-1',
      now: fixedClock().now(),
    },
  ]);
  const change = recorder.changes[0];
  assert.equal(change?.kind, 'created');
  assert.equal(change?.recordType, 'user');
  assert.ok(!JSON.stringify(change).includes('plain-1') && !JSON.stringify(change).includes('hash-1'));
});

test('INV-6: the same key and body replays the account without a second insert and without the password', async () => {
  const { create, inserted, recorder } = setup();
  const first = await create(admin, input, idem());
  const second = await create(admin, input, idem());
  assert.ok(first.ok && second.ok);
  assert.equal(second.value.user.id, first.value.user.id);
  assert.equal(second.value.oneTimePassword, null);
  assert.equal(inserted.length, 1);
  assert.equal(recorder.changes.length, 1);
});

test('INV-6: the same key with another body is idempotency.mismatch', async () => {
  const { create } = setup();
  await create(admin, input, idem('key-0000-0001', 'hash-a'));
  const res = await create(admin, input, idem('key-0000-0001', 'hash-b'));
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'idempotency.mismatch');
});

test('without user.manage: access.forbidden, no password is even made', async () => {
  const { create, passwords } = setup({ checker: denyAll });
  const res = await create(admin, input, idem());
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'access.forbidden');
  assert.equal(passwords.issued, 0);
});

test('a broken shape is validation.invalid with the field, before any lookup', async () => {
  const { create } = setup({ departments: { find: async () => assert.fail('no lookup for a bad shape') } });
  const res = await create(admin, { ...input, jobTitleId: null }, idem());
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'validation.invalid');
  assert.equal(res.error.context?.['field'], 'jobTitleId');
});

test('an unknown department is department.not_found; a foreign job title is job_title.not_found', async () => {
  const unknownDepartment = await setup({ departments: { find: async () => null } }).create(admin, input, idem());
  assert.ok(!unknownDepartment.ok);
  assert.equal(unknownDepartment.error.code, 'department.not_found');

  const foreignTitle = await setup({ jobTitles: { find: async () => null } }).create(admin, input, idem());
  assert.ok(!foreignTitle.ok);
  assert.equal(foreignTitle.error.code, 'job_title.not_found');
});

test('a taken email is user.email_taken; a second manager is user.manager_exists; neither is recorded', async () => {
  for (const [kind, code] of [['email_taken', 'user.email_taken'], ['manager_exists', 'user.manager_exists']] as const) {
    const { create, recorder } = setup({ accounts: fakeAccountRepository({ insert: async () => ({ kind }) }) });
    const res = await create(admin, { ...input, role: 'manager', jobTitleId: null }, idem());
    assert.ok(!res.ok);
    assert.equal(res.error.code, code);
    assert.equal(recorder.changes.length, 0);
  }
});

test('an administrator outside any department: no department lookup, role employee formally', async () => {
  const { create, inserted } = setup({ departments: { find: async () => assert.fail('no department to look up') } });
  const res = await create(admin, { ...input, isAdmin: true, departmentId: null, jobTitleId: null }, idem());
  assert.ok(res.ok);
  assert.equal(inserted.length, 1);
});
