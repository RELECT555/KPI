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
import { projectColorFor } from '../domain/project-color.js';
import { makeAttachProjects, type AttachProjectsDeps } from './attach-projects.js';
import { DIRECTORY_MANAGE } from './extensions/actions.js';
import type { NewProject } from './ports.js';
import { fakeAzureProjectsRepository, fakeProjectRepository, project } from './repository-fake.js';

const manager = viewerIn(DEPARTMENT_A);
const admin = viewerIn(null, { isAdmin: true });
const cache = [
  { id: 'c1', externalId: 'ext-1', name: 'Alpha' },
  { id: 'c2', externalId: 'ext-2', name: 'Beta' },
];

function setup(overrides: Partial<AttachProjectsDeps> = {}, existing: string[] = []) {
  const inserted: NewProject[] = [];
  const recorder = recordingRecorder();
  const deps: AttachProjectsDeps = {
    projects: fakeProjectRepository({
      insertMissing: async (items) => {
        const fresh = items.filter((i) => !existing.includes(i.externalId));
        inserted.push(...fresh);
        return fresh.map((i) => ({ ...project(i.id, i.departmentId, i.externalId, i.name), color: i.color }));
      },
      listByExternalIds: async (d, ids) => ids.map((e) => project(`p-${e}`, d, e)),
    }),
    azureProjects: fakeAzureProjectsRepository({ findActive: async (ids) => cache.filter((c) => ids.includes(c.id)) }),
    departments: { find: async (id) => ({ id, name: 'D' }) },
    checker: allow(DIRECTORY_MANAGE),
    recorder,
    idempotency: memoryIdempotency(),
    runInTx: passthroughTx,
    clock: fixedClock(),
    ids: counterIds(),
    ...overrides,
  };
  return { attach: makeAttachProjects(deps), inserted, recorder };
}

test('creates projects with external_id, name and the colour of the external id, and records each', async () => {
  const { attach, inserted, recorder } = setup();
  const res = await attach(manager, { azureProjectIds: ['c1', 'c2'] }, idem());
  assert.ok(res.ok);
  assert.equal(res.value.length, 2);
  assert.deepEqual(inserted.map((i) => [i.departmentId, i.externalId, i.name, i.color]), [
    [DEPARTMENT_A, 'ext-1', 'Alpha', projectColorFor('ext-1')],
    [DEPARTMENT_A, 'ext-2', 'Beta', projectColorFor('ext-2')],
  ]);
  assert.deepEqual(recorder.changes.map((c) => [c.recordType, c.kind]), [['project', 'created'], ['project', 'created']]);
});

test('a repeat does not create duplicates: only the missing are inserted and recorded, all are returned', async () => {
  const { attach, inserted, recorder } = setup({}, ['ext-1']);
  const res = await attach(manager, { azureProjectIds: ['c1', 'c2', 'c1'] }, idem());
  assert.ok(res.ok);
  assert.deepEqual(inserted.map((i) => i.externalId), ['ext-2']);
  assert.equal(recorder.changes.length, 1);
  assert.deepEqual(res.value.map((p) => p.externalId), ['ext-1', 'ext-2']);
});

test('an unknown, foreign or inactive azure project id is project.not_found and nothing is written', async () => {
  const { attach, inserted, recorder } = setup();
  const res = await attach(manager, { azureProjectIds: ['c1', 'nope'] }, idem());
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'project.not_found');
  assert.deepEqual(inserted, []);
  assert.deepEqual(recorder.changes, []);
});

test('INV-1: a departmentId from a manager is ignored; an administrator picks it, and needs one', async () => {
  const m = setup();
  assert.ok((await m.attach(manager, { azureProjectIds: ['c1'], departmentId: DEPARTMENT_B }, idem())).ok);
  assert.deepEqual(m.inserted.map((i) => i.departmentId), [DEPARTMENT_A]);
  const a = setup();
  assert.ok((await a.attach(admin, { azureProjectIds: ['c1'], departmentId: DEPARTMENT_B }, idem())).ok);
  assert.deepEqual(a.inserted.map((i) => i.departmentId), [DEPARTMENT_B]);
  const none = await a.attach(admin, { azureProjectIds: ['c1'] }, idem('key-0000-0002'));
  assert.ok(!none.ok);
  assert.equal(none.error.code, 'validation.invalid');
});

test('an unknown department of an administrator is department.not_found', async () => {
  const { attach, inserted } = setup({ departments: { find: async () => null } });
  const res = await attach(admin, { azureProjectIds: ['c1'], departmentId: DEPARTMENT_B }, idem());
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'department.not_found');
  assert.deepEqual(inserted, []);
});

test('without directory.manage: access.forbidden', async () => {
  const { attach, inserted } = setup({ checker: denyAll });
  const res = await attach(manager, { azureProjectIds: ['c1'] }, idem());
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'access.forbidden');
  assert.deepEqual(inserted, []);
});
