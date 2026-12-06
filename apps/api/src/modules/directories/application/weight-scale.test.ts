import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  allow,
  DEPARTMENT_A,
  denyAll,
  fixedClock,
  passthroughTx,
  recordingRecorder,
  viewerIn,
} from '../../../platform/extensions/testing/index.js';
import { err } from '../../../shared/result/index.js';
import { ConflictError } from '../../../shared/errors/index.js';
import { DIRECTORY_MANAGE, DIRECTORY_READ } from './extensions/actions.js';
import { makeGetWeightScale } from './get-weight-scale.js';
import { fakeWeightScaleRepository, weightScale } from './repository-fake.js';
import { makeSetWeightScale, type SetWeightScaleDeps } from './set-weight-scale.js';

const manager = viewerIn(DEPARTMENT_A);

function setup(overrides: Partial<SetWeightScaleDeps> = {}) {
  const recorder = recordingRecorder();
  const writes: number[] = [];
  const deps: SetWeightScaleDeps = {
    weightScales: fakeWeightScaleRepository({
      findInDepartment: async (d) => weightScale(d, 10, 15, 20, 3),
      update: async (d, patch) => (
        writes.push(patch.version),
        { kind: 'updated', scale: weightScale(d, patch.weights.s, patch.weights.m, patch.weights.l, patch.version + 1) }
      ),
    }),
    checker: allow(DIRECTORY_MANAGE),
    recorder,
    guards: [],
    runInTx: passthroughTx,
    clock: fixedClock(),
    ...overrides,
  };
  return { set: makeSetWeightScale(deps), recorder, writes };
}

test('saves the scale, bumps the version and records the changed weights', async () => {
  const { set, recorder } = setup();
  const res = await set(manager, {}, { s: 10, m: 18, l: 25, version: 3 });
  assert.ok(res.ok);
  assert.equal(res.value.version, 4);
  assert.deepEqual(recorder.changes[0]?.delta, { m: [15, 18], l: [20, 25] });
  assert.equal(recorder.changes[0]?.recordType, 'weight_scale');
});

test('S < M < L inside 1..100 is enforced: weight_scale.invalid, nothing written', async () => {
  const { set, writes, recorder } = setup();
  for (const bad of [{ s: 15, m: 15, l: 20 }, { s: 0, m: 5, l: 10 }, { s: 10, m: 20, l: 101 }, { s: 20, m: 15, l: 10 }]) {
    const res = await set(manager, {}, { ...bad, version: 3 });
    assert.ok(!res.ok);
    assert.equal(res.error.code, 'weight_scale.invalid');
  }
  assert.deepEqual(writes, []);
  assert.equal(recorder.changes.length, 0);
});

test('INV-5: a stale version is weight_scale.version_conflict with currentVersion', async () => {
  const { set } = setup({
    weightScales: fakeWeightScaleRepository({
      findInDepartment: async (d) => weightScale(d, 10, 15, 20, 5),
      update: async () => ({ kind: 'stale', currentVersion: 5 }),
    }),
  });
  const res = await set(manager, {}, { s: 10, m: 15, l: 20, version: 3 });
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'weight_scale.version_conflict');
  assert.deepEqual(res.error.context, { currentVersion: 5 });
});

test('INV-2: a lock guard that refuses (published period) stops the write', async () => {
  const locked = new ConflictError('Period is published', {}, 'period.locked');
  const { set, writes } = setup({ guards: [{ assertWritableInTx: async () => err(locked) }] });
  const res = await set(manager, {}, { s: 10, m: 15, l: 20, version: 3 });
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'period.locked');
  assert.deepEqual(writes, []);
});

test('without directory.manage: access.forbidden; an administrator outside a department must name one', async () => {
  const denied = await setup({ checker: denyAll }).set(manager, {}, { s: 10, m: 15, l: 20, version: 3 });
  assert.ok(!denied.ok);
  assert.equal(denied.error.code, 'access.forbidden');
  const noDepartment = await setup().set(viewerIn(null, { isAdmin: true }), {}, { s: 10, m: 15, l: 20, version: 3 });
  assert.ok(!noDepartment.ok);
  assert.equal(noDepartment.error.code, 'validation.invalid');
});

test('get: reads the viewer department only; an unknown one is the same 404', async () => {
  const asked: string[] = [];
  const get = makeGetWeightScale({
    weightScales: fakeWeightScaleRepository({ findInDepartment: async (d) => (asked.push(d), weightScale(d)) }),
    checker: allow(DIRECTORY_READ),
  });
  const other = viewerIn(DEPARTMENT_A);
  assert.ok((await get(other, { departmentId: '00000000-0000-4000-8000-00000000000b' as never })).ok);
  assert.deepEqual(asked, [DEPARTMENT_A]);

  const none = await get(viewerIn(null, { isAdmin: true }), {});
  assert.ok(!none.ok);
  assert.equal(none.error.code, 'department.not_found');
});
