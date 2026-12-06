import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  allow,
  counterIds,
  denyAll,
  fixedClock,
  idem,
  memoryIdempotency,
  passthroughTx,
  recordingRecorder,
  viewerIn,
} from '../../../platform/extensions/testing/index.js';
import { USER_MANAGE } from '../ports/index.js';
import { makeCreateDepartment, type CreateDepartmentDeps } from './create-department.js';
import { department, fakeDepartmentRepository } from './repository-fake.js';

const admin = viewerIn(null, { isAdmin: true });

function setup(overrides: Partial<CreateDepartmentDeps> = {}) {
  const trace: string[] = [];
  const recorder = recordingRecorder();
  const deps: CreateDepartmentDeps = {
    departments: fakeDepartmentRepository({
      insert: async ({ id, name }) => (trace.push('insert'), department(id, name)),
      find: async (id) => department(id, 'Existing'),
    }),
    checker: allow(USER_MANAGE),
    recorder,
    listeners: [{ onCreatedInTx: async () => void trace.push('listener') }],
    idempotency: memoryIdempotency(),
    runInTx: passthroughTx,
    clock: fixedClock(),
    ids: counterIds(),
    ...overrides,
  };
  return { create: makeCreateDepartment(deps), trace, recorder };
}

test('creates the department, runs the listeners and records the change', async () => {
  const { create, trace, recorder } = setup();
  const res = await create(admin, { name: '  Продукты ' }, idem());
  assert.ok(res.ok);
  assert.equal(res.value.name, 'Продукты');
  assert.deepEqual(trace, ['insert', 'listener']);
  assert.equal(recorder.changes.length, 1);
  assert.equal(recorder.changes[0]?.kind, 'created');
  assert.equal(recorder.changes[0]?.departmentId, res.value.id);
});

test('without user.manage: access.forbidden and nothing is written', async () => {
  const { create, trace, recorder } = setup({ checker: denyAll });
  const res = await create(admin, { name: 'X' }, idem());
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'access.forbidden');
  assert.deepEqual(trace, []);
  assert.equal(recorder.changes.length, 0);
});

test('an empty or overlong name is a validation error', async () => {
  const { create } = setup();
  for (const name of ['  ', 'x'.repeat(101)]) {
    const res = await create(admin, { name }, idem());
    assert.ok(!res.ok);
    assert.equal(res.error.code, 'validation.invalid');
  }
});

test('a taken name is department.name_taken', async () => {
  const { create, recorder } = setup({ departments: fakeDepartmentRepository({ insert: async () => null }) });
  const res = await create(admin, { name: 'Dup' }, idem());
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'department.name_taken');
  assert.equal(recorder.changes.length, 0);
});

test('INV-6: the same key and body replays, another body is idempotency.mismatch', async () => {
  const { create, trace } = setup();
  const first = await create(admin, { name: 'A' }, idem('key-0000-0001', 'h1'));
  const again = await create(admin, { name: 'A' }, idem('key-0000-0001', 'h1'));
  assert.ok(first.ok && again.ok);
  assert.equal(trace.filter((t) => t === 'insert').length, 1);
  const other = await create(admin, { name: 'B' }, idem('key-0000-0001', 'h2'));
  assert.ok(!other.ok);
  assert.equal(other.error.code, 'idempotency.mismatch');
});

test('an infrastructure failure inside the transaction propagates, it is not a Result', async () => {
  const { create } = setup({ listeners: [{ onCreatedInTx: async () => Promise.reject(new Error('db down')) }] });
  await assert.rejects(() => create(admin, { name: 'A' }, idem()), /db down/);
});
