import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allow, DEPARTMENT_A, DEPARTMENT_B, denyAll, passthroughTx, recordingRecorder, viewerIn } from '../../../platform/extensions/testing/index.js';
import { brand, type JobTitleId } from '../../../shared/ids/index.js';
import { makeDeleteJobTitle, type DeleteJobTitleDeps } from './delete-job-title.js';
import { DIRECTORY_MANAGE } from './extensions/actions.js';
import { fakeJobTitleRepository, jobTitle } from './repository-fake.js';
import type { JobTitleDelete } from './ports.js';

const id = brand<JobTitleId>('00000000-0000-4000-8000-0000000000e2');
const manager = viewerIn(DEPARTMENT_A);

function setup(outcome: JobTitleDelete = { kind: 'deleted' }, overrides: Partial<DeleteJobTitleDeps> = {}) {
  const recorder = recordingRecorder();
  const deps: DeleteJobTitleDeps = {
    jobTitles: fakeJobTitleRepository({
      findInDepartment: async (d) => (d === DEPARTMENT_A ? jobTitle(id, DEPARTMENT_A, 'Аналитик') : null),
      delete: async () => outcome,
    }),
    checker: allow(DIRECTORY_MANAGE),
    recorder,
    runInTx: passthroughTx,
    ...overrides,
  };
  return { del: makeDeleteJobTitle(deps), recorder };
}

test('deletes the title and records it', async () => {
  const { del, recorder } = setup();
  const res = await del(manager, id, 1);
  assert.ok(res.ok);
  assert.equal(recorder.changes[0]?.kind, 'deleted');
  assert.deepEqual(recorder.changes[0]?.delta, { name: ['Аналитик', null] });
});

test('a title still in use is job_title.in_use and nothing is recorded', async () => {
  const { del, recorder } = setup({ kind: 'in_use' });
  const res = await del(manager, id, 1);
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'job_title.in_use');
  assert.equal(recorder.changes.length, 0);
});

test('INV-1: another department gets job_title.not_found without a delete', async () => {
  const { del } = setup({ kind: 'deleted' }, {
    jobTitles: fakeJobTitleRepository({ findInDepartment: async () => null }),
  });
  const res = await del(viewerIn(DEPARTMENT_B), id, 1);
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'job_title.not_found');
});

test('a stale version is job_title.version_conflict; without the action access.forbidden', async () => {
  const stale = await setup({ kind: 'stale', currentVersion: 7 }).del(manager, id, 1);
  assert.ok(!stale.ok);
  assert.equal(stale.error.code, 'job_title.version_conflict');
  const denied = await setup({ kind: 'deleted' }, { checker: denyAll }).del(manager, id, 1);
  assert.ok(!denied.ok);
  assert.equal(denied.error.code, 'access.forbidden');
});
