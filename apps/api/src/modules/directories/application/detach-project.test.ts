import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allow, DEPARTMENT_A, DEPARTMENT_B, denyAll, passthroughTx, recordingRecorder, viewerIn } from '../../../platform/extensions/testing/index.js';
import { brand, type ProjectId } from '../../../shared/ids/index.js';
import { makeDetachProject, type DetachProjectDeps } from './detach-project.js';
import { DIRECTORY_MANAGE } from './extensions/actions.js';
import type { ProjectDelete } from './ports.js';
import { fakeProjectRepository, project } from './repository-fake.js';

const id = brand<ProjectId>('30000000-0000-4000-8000-000000000001');
const manager = viewerIn(DEPARTMENT_A);
const admin = viewerIn(null, { isAdmin: true });

function setup(outcome: ProjectDelete = { kind: 'deleted' }, overrides: Partial<DetachProjectDeps> = {}) {
  const recorder = recordingRecorder();
  const deleted: string[] = [];
  const deps: DetachProjectDeps = {
    projects: fakeProjectRepository({
      findInDepartment: async (d, i) => (d === DEPARTMENT_A ? project(i, d) : null),
      findAnyDepartment: async (i) => project(i, DEPARTMENT_B),
      delete: async (i) => (deleted.push(i), outcome),
    }),
    checker: allow(DIRECTORY_MANAGE),
    recorder,
    runInTx: passthroughTx,
    ...overrides,
  };
  return { detach: makeDetachProject(deps), recorder, deleted };
}

test('a manager detaches a project of their department and it is recorded', async () => {
  const { detach, recorder, deleted } = setup();
  const res = await detach(manager, id);
  assert.ok(res.ok);
  assert.deepEqual(deleted, [id]);
  assert.deepEqual(recorder.changes.map((c) => [c.recordType, c.kind, c.departmentId]), [['project', 'deleted', DEPARTMENT_A]]);
});

test('INV-1: a project of another department is project.not_found, nothing is deleted', async () => {
  const { detach, deleted } = setup({ kind: 'deleted' });
  const res = await detach(viewerIn(DEPARTMENT_B), id);
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'project.not_found');
  assert.deepEqual(deleted, []);
});

test('an administrator addresses the project by id alone', async () => {
  const { detach, recorder } = setup();
  assert.ok((await detach(admin, id)).ok);
  assert.equal(recorder.changes[0]?.departmentId, DEPARTMENT_B);
});

test('a project a criterion refers to (foreign key) is project.in_use and not recorded', async () => {
  const { detach, recorder } = setup({ kind: 'in_use' });
  const res = await detach(manager, id);
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'project.in_use');
  assert.deepEqual(recorder.changes, []);
});

test('a row gone meanwhile is project.not_found', async () => {
  const { detach } = setup({ kind: 'missing' });
  const res = await detach(manager, id);
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'project.not_found');
});

test('without directory.manage: access.forbidden', async () => {
  const { detach, deleted } = setup({ kind: 'deleted' }, { checker: denyAll });
  const res = await detach(manager, id);
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'access.forbidden');
  assert.deepEqual(deleted, []);
});
