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
import type { JobTitleChange, JobTitleChangeListener, ResetImpact } from '../../../platform/extensions/index.js';
import type { User } from '../domain/user.js';
import { USER_JOB_TITLE_CHANGE } from './extensions/actions.js';
import { admin, employee, fakeAccountRepository, jobTitleId, manager, userId } from './repository-fake.js';
import { makeSetJobTitle, type SetJobTitleDeps } from './set-job-title.js';

const viewer = viewerIn(DEPARTMENT_A);
const NOTHING: ResetImpact = { employees: 0, reviews: 0, items: 0 };
const input = { jobTitleId: jobTitleId(2), version: 1, confirmReset: false };

function listener(name: string, trace: string[], impact: ResetImpact = NOTHING): JobTitleChangeListener {
  return {
    previewInTx: async () => (trace.push(`preview:${name}`), impact),
    applyInTx: async (_tx, change: JobTitleChange) => (trace.push(`apply:${name}:${change.toJobTitleId}`), impact),
  };
}

function setup(target: User | null, listeners: readonly JobTitleChangeListener[], overrides: Partial<SetJobTitleDeps> = {}) {
  const trace: string[] = [];
  const recorder = recordingRecorder();
  const deps: SetJobTitleDeps = {
    accounts: fakeAccountRepository({
      lockInDepartment: async (d) => (target && target.departmentId === d ? target : null),
      update: async (id, version, write) => (
        trace.push(`update:${write.jobTitleId}`),
        { kind: 'updated', user: { ...(target as User), id, jobTitleId: write.jobTitleId, version: version + 1 } }
      ),
    }),
    jobTitles: { find: async (d, id) => (id === jobTitleId(99) ? null : { id, departmentId: d, name: 'T' }) },
    listeners,
    checker: allow(USER_JOB_TITLE_CHANGE),
    recorder,
    runInTx: passthroughTx,
    clock: fixedClock(),
    ...overrides,
  };
  return { set: makeSetJobTitle(deps), trace, recorder };
}

test('INV-8: without confirmation and with scores at stake: 409 user.reset_confirmation_required, the sum in meta, nothing written', async () => {
  const trace: string[] = [];
  const { set, recorder } = setup(employee(1), [listener('periods', trace), listener('reviews', trace, { employees: 1, reviews: 1, items: 6 })], {});
  const res = await set(viewer, userId(1), input);
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'user.reset_confirmation_required');
  assert.deepEqual(res.error.context, { affected: { employees: 1, reviews: 1, items: 6 } });
  assert.deepEqual(trace, ['preview:periods', 'preview:reviews']);
  assert.equal(recorder.changes.length, 0);
});

test('confirmed: the title, then every listener in order, then the history — in the same transaction', async () => {
  const trace: string[] = [];
  const { set, trace: writes, recorder } = setup(employee(1), [listener('periods', trace), listener('reviews', trace, { employees: 1, reviews: 1, items: 6 })]);
  const res = await set(viewer, userId(1), { ...input, confirmReset: true });
  assert.ok(res.ok);
  assert.equal(res.value.jobTitleId, jobTitleId(2));
  assert.equal(res.value.version, 2);
  assert.deepEqual(writes, [`update:${jobTitleId(2)}`]);
  assert.deepEqual(trace, ['preview:periods', 'preview:reviews', `apply:periods:${jobTitleId(2)}`, `apply:reviews:${jobTitleId(2)}`]);
  assert.deepEqual(recorder.changes[0]?.delta, { jobTitleId: [jobTitleId(1), jobTitleId(2)] });
  assert.equal(recorder.changes[0]?.recordVersion, 2);
});

test('Q-K15: nothing at stake (no active quarter) — changes without any confirmation', async () => {
  const trace: string[] = [];
  const { set } = setup(employee(1), [listener('periods', trace)]);
  const res = await set(viewer, userId(1), input);
  assert.ok(res.ok);
  assert.deepEqual(trace, ['preview:periods', `apply:periods:${jobTitleId(2)}`]);
});

test('the same title: nothing is previewed, written or recorded', async () => {
  const trace: string[] = [];
  const { set, trace: writes, recorder } = setup(employee(1), [listener('periods', trace)]);
  const res = await set(viewer, userId(1), { ...input, jobTitleId: jobTitleId(1) });
  assert.ok(res.ok);
  assert.deepEqual([...trace, ...writes], []);
  assert.equal(recorder.changes.length, 0);
});

test('INV-5: a stale version is user.version_conflict', async () => {
  const res = await setup(employee(1, { version: 3 }), []).set(viewer, userId(1), input);
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'user.version_conflict');
  assert.deepEqual(res.error.context, { currentVersion: 3 });
});

test('a manager has no job title: user.not_employee', async () => {
  const res = await setup(manager(1), []).set(viewer, userId(1), input);
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'user.not_employee');
});

test('an administrator outside any department is in no department: as missing as a foreign user', async () => {
  const res = await setup(admin(1), []).set(viewer, userId(1), input);
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'user.not_found');
});

test('INV-1: a user of another department and an unknown one are the same user.not_found', async () => {
  const foreign = await setup(employee(1, { departmentId: viewerIn(null).departmentId }), []).set(viewer, userId(1), input);
  const unknown = await setup(null, []).set(viewer, userId(1), input);
  assert.ok(!foreign.ok && !unknown.ok);
  assert.deepEqual(foreign.error, unknown.error);
  assert.equal(foreign.error.code, 'user.not_found');
});

test('a job title of another department is job_title.not_found', async () => {
  const res = await setup(employee(1), []).set(viewer, userId(1), { ...input, jobTitleId: jobTitleId(99) });
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'job_title.not_found');
});

test('without user.job_title.change: access.forbidden; a viewer without a department finds no one', async () => {
  const denied = await setup(employee(1), [], { checker: denyAll }).set(viewer, userId(1), input);
  assert.ok(!denied.ok);
  assert.equal(denied.error.code, 'access.forbidden');
  const nowhere = await setup(employee(1), []).set(viewerIn(null), userId(1), input);
  assert.ok(!nowhere.ok);
  assert.equal(nowhere.error.code, 'user.not_found');
});
