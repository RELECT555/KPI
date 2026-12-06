import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  allow,
  DEPARTMENT_A,
  DEPARTMENT_B,
  denyAll,
  fixedClock,
  passthroughTx,
  recordingRecorder,
  viewerIn,
} from '../../../platform/extensions/testing/index.js';
import { brand, type JobTitleId } from '../../../shared/ids/index.js';
import { DIRECTORY_MANAGE } from './extensions/actions.js';
import { fakeJobTitleRepository, jobTitle } from './repository-fake.js';
import { makeUpdateJobTitle, type UpdateJobTitleDeps } from './update-job-title.js';

const id = brand<JobTitleId>('00000000-0000-4000-8000-0000000000e1');
const manager = viewerIn(DEPARTMENT_A);

function setup(overrides: Partial<UpdateJobTitleDeps> = {}, existing = jobTitle(id, DEPARTMENT_A, 'Old', 2)) {
  const recorder = recordingRecorder();
  const writes: string[] = [];
  const deps: UpdateJobTitleDeps = {
    jobTitles: fakeJobTitleRepository({
      findInDepartment: async (departmentId) => (departmentId === existing.departmentId ? existing : null),
      findAnyDepartment: async () => existing,
      update: async (_id, patch) => (
        writes.push(patch.name),
        { kind: 'updated', jobTitle: jobTitle(id, existing.departmentId, patch.name, patch.version + 1) }
      ),
    }),
    checker: allow(DIRECTORY_MANAGE),
    recorder,
    runInTx: passthroughTx,
    clock: fixedClock(),
    ...overrides,
  };
  return { update: makeUpdateJobTitle(deps), recorder, writes };
}

test('renames, records the delta and calls nothing that could reset scores', async () => {
  const { update, recorder } = setup();
  const res = await update(manager, id, { name: ' New ', version: 2 });
  assert.ok(res.ok);
  assert.deepEqual(recorder.changes[0]?.delta, { name: ['Old', 'New'] });
  assert.equal(recorder.changes[0]?.departmentId, DEPARTMENT_A);
});

test('INV-1: a title of another department is as missing as an unknown one', async () => {
  const { update, writes } = setup();
  const res = await update(viewerIn(DEPARTMENT_B), id, { name: 'New', version: 2 });
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'job_title.not_found');
  assert.deepEqual(writes, []);
});

test('an administrator reaches the title by id alone', async () => {
  const { update } = setup();
  const res = await update(viewerIn(null, { isAdmin: true }), id, { name: 'New', version: 2 });
  assert.ok(res.ok);
});

test('INV-5: a stale version is job_title.version_conflict with currentVersion', async () => {
  const { update, recorder } = setup({
    jobTitles: fakeJobTitleRepository({
      findInDepartment: async () => jobTitle(id, DEPARTMENT_A, 'Old', 4),
      update: async () => ({ kind: 'stale', currentVersion: 4 }),
    }),
  });
  const res = await update(manager, id, { name: 'New', version: 2 });
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'job_title.version_conflict');
  assert.deepEqual(res.error.context, { currentVersion: 4 });
  assert.equal(recorder.changes.length, 0);
});

test('a name taken is job_title.name_taken; without the action access.forbidden', async () => {
  const taken = setup({
    jobTitles: fakeJobTitleRepository({
      findInDepartment: async () => jobTitle(id, DEPARTMENT_A),
      update: async () => ({ kind: 'name_taken' }),
    }),
  });
  const a = await taken.update(manager, id, { name: 'Dup', version: 1 });
  assert.ok(!a.ok);
  assert.equal(a.error.code, 'job_title.name_taken');

  const denied = setup({ checker: denyAll });
  const b = await denied.update(manager, id, { name: 'X', version: 1 });
  assert.ok(!b.ok);
  assert.equal(b.error.code, 'access.forbidden');
});
