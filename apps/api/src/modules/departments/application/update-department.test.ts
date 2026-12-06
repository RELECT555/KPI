import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allow, denyAll, fixedClock, passthroughTx, recordingRecorder, viewerIn } from '../../../platform/extensions/testing/index.js';
import { brand, type DepartmentId } from '../../../shared/ids/index.js';
import { USER_MANAGE } from '../ports/index.js';
import { department, fakeDepartmentRepository } from './repository-fake.js';
import { makeUpdateDepartment, type UpdateDepartmentDeps } from './update-department.js';

const admin = viewerIn(null, { isAdmin: true });
const id = brand<DepartmentId>('00000000-0000-4000-8000-0000000000d1');

function setup(overrides: Partial<UpdateDepartmentDeps> = {}) {
  const recorder = recordingRecorder();
  const deps: UpdateDepartmentDeps = {
    departments: fakeDepartmentRepository({
      find: async () => department(id, 'Old', 3),
      update: async (_id, patch) => ({ kind: 'updated', department: department(id, patch.name, patch.version + 1) }),
    }),
    checker: allow(USER_MANAGE),
    recorder,
    runInTx: passthroughTx,
    clock: fixedClock(),
    ...overrides,
  };
  return { update: makeUpdateDepartment(deps), recorder };
}

test('renames and records the delta', async () => {
  const { update, recorder } = setup();
  const res = await update(admin, id, { name: ' New ', version: 3 });
  assert.ok(res.ok);
  assert.equal(res.value.name, 'New');
  assert.deepEqual(recorder.changes[0]?.delta, { name: ['Old', 'New'] });
});

test('without user.manage: access.forbidden', async () => {
  const { update, recorder } = setup({ checker: denyAll });
  const res = await update(admin, id, { name: 'New', version: 3 });
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'access.forbidden');
  assert.equal(recorder.changes.length, 0);
});

test('INV-5: a stale version is department.version_conflict with currentVersion', async () => {
  const departments = fakeDepartmentRepository({
    find: async () => department(id, 'Old', 5),
    update: async () => ({ kind: 'stale', currentVersion: 5 }),
  });
  const { update, recorder } = setup({ departments });
  const res = await update(admin, id, { name: 'New', version: 3 });
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'department.version_conflict');
  assert.deepEqual(res.error.context, { currentVersion: 5 });
  assert.equal(recorder.changes.length, 0);
});

test('an unknown department is department.not_found, a taken name department.name_taken', async () => {
  const missing = setup({ departments: fakeDepartmentRepository({ find: async () => null }) });
  const a = await missing.update(admin, id, { name: 'X', version: 1 });
  assert.ok(!a.ok);
  assert.equal(a.error.code, 'department.not_found');

  const taken = setup({
    departments: fakeDepartmentRepository({ find: async () => department(id), update: async () => ({ kind: 'name_taken' }) }),
  });
  const b = await taken.update(admin, id, { name: 'X', version: 1 });
  assert.ok(!b.ok);
  assert.equal(b.error.code, 'department.name_taken');
});
