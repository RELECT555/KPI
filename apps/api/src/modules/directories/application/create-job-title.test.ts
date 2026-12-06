import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  allow,
  counterIds,
  DEPARTMENT_A,
  DEPARTMENT_B,
  denyAll,
  fixedClock,
  idem,
  memoryIdempotency,
  passthroughTx,
  recordingRecorder,
  viewerIn,
} from '../../../platform/extensions/testing/index.js';
import { makeCreateJobTitle, type CreateJobTitleDeps } from './create-job-title.js';
import { DIRECTORY_MANAGE } from './extensions/actions.js';
import { fakeJobTitleRepository, jobTitle } from './repository-fake.js';

const manager = viewerIn(DEPARTMENT_A);
const admin = viewerIn(null, { isAdmin: true });

function setup(overrides: Partial<CreateJobTitleDeps> = {}) {
  const inserted: { departmentId: string; name: string }[] = [];
  const recorder = recordingRecorder();
  const deps: CreateJobTitleDeps = {
    jobTitles: fakeJobTitleRepository({
      insert: async (i) => (inserted.push(i), jobTitle(i.id, i.departmentId, i.name)),
      findAnyDepartment: async (id) => jobTitle(id, DEPARTMENT_A),
    }),
    departments: { find: async (id) => ({ id, name: 'D' }) },
    checker: allow(DIRECTORY_MANAGE),
    recorder,
    idempotency: memoryIdempotency(),
    runInTx: passthroughTx,
    clock: fixedClock(),
    ids: counterIds(),
    ...overrides,
  };
  return { create: makeCreateJobTitle(deps), inserted, recorder };
}

test('a manager creates a title in their own department and it is recorded', async () => {
  const { create, inserted, recorder } = setup();
  const res = await create(manager, { name: '  Тестировщик ' }, idem());
  assert.ok(res.ok);
  assert.equal(res.value.name, 'Тестировщик');
  assert.deepEqual(inserted.map((i) => i.departmentId), [DEPARTMENT_A]);
  assert.equal(recorder.changes[0]?.recordType, 'job_title');
});

test('INV-1: a departmentId from a manager is ignored — the title lands in their own department', async () => {
  const { create, inserted } = setup();
  const res = await create(manager, { name: 'X', departmentId: DEPARTMENT_B }, idem());
  assert.ok(res.ok);
  assert.deepEqual(inserted.map((i) => i.departmentId), [DEPARTMENT_A]);
});

test('an administrator picks the department; none at all is a validation error', async () => {
  const { create, inserted } = setup();
  assert.ok((await create(admin, { name: 'X', departmentId: DEPARTMENT_B }, idem())).ok);
  assert.deepEqual(inserted.map((i) => i.departmentId), [DEPARTMENT_B]);
  const none = await create(admin, { name: 'Y' }, idem('key-0000-0002'));
  assert.ok(!none.ok);
  assert.equal(none.error.code, 'validation.invalid');
});

test('an unknown department of an administrator is department.not_found, nothing is written', async () => {
  const { create, inserted } = setup({ departments: { find: async () => null } });
  const res = await create(admin, { name: 'X', departmentId: DEPARTMENT_B }, idem());
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'department.not_found');
  assert.deepEqual(inserted, []);
});

test('without directory.manage: access.forbidden, nothing written', async () => {
  const { create, inserted, recorder } = setup({ checker: denyAll });
  const res = await create(manager, { name: 'X' }, idem());
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'access.forbidden');
  assert.deepEqual(inserted, []);
  assert.equal(recorder.changes.length, 0);
});

test('a name taken in the department is job_title.name_taken', async () => {
  const { create } = setup({ jobTitles: fakeJobTitleRepository({ insert: async () => null }) });
  const res = await create(manager, { name: 'Разработчик' }, idem());
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'job_title.name_taken');
});

test('INV-6: the same key and body replays without a second insert; another body is a mismatch', async () => {
  const { create, inserted } = setup();
  assert.ok((await create(manager, { name: 'A' }, idem('key-0000-0001', 'h1'))).ok);
  assert.ok((await create(manager, { name: 'A' }, idem('key-0000-0001', 'h1'))).ok);
  assert.equal(inserted.length, 1);
  const other = await create(manager, { name: 'B' }, idem('key-0000-0001', 'h2'));
  assert.ok(!other.ok);
  assert.equal(other.error.code, 'idempotency.mismatch');
});

test('an infrastructure failure inside the transaction propagates', async () => {
  const { create } = setup({ jobTitles: fakeJobTitleRepository({ insert: async () => Promise.reject(new Error('db down')) }) });
  await assert.rejects(() => create(manager, { name: 'A' }, idem()), /db down/);
});
