import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allow, DEPARTMENT_A, DEPARTMENT_B, denyAll, viewerIn } from '../../../platform/extensions/testing/index.js';
import type { DepartmentId } from '../../../shared/ids/index.js';
import { DIRECTORY_MANAGE } from './extensions/actions.js';
import { makeListAzureProjects } from './list-azure-projects.js';
import { fakeAzureProjectsRepository } from './repository-fake.js';

function setup(checker = allow(DIRECTORY_MANAGE)) {
  const asked: (DepartmentId | null)[] = [];
  const list = makeListAzureProjects({
    azureProjects: fakeAzureProjectsRepository({
      listActive: async (d) => (asked.push(d), [{ id: 'a1', externalId: 'e1', name: 'Alpha', url: null, attached: d === DEPARTMENT_A }]),
    }),
    checker,
  });
  return { list, asked };
}

test('a manager sees `attached` for their own department; a departmentId of theirs is ignored', async () => {
  const { list, asked } = setup();
  const res = await list(viewerIn(DEPARTMENT_A), { departmentId: DEPARTMENT_B });
  assert.ok(res.ok);
  assert.deepEqual(asked, [DEPARTMENT_A]);
  assert.equal(res.value[0]?.attached, true);
});

test('an administrator picks the department; with none, nothing is attached', async () => {
  const { list, asked } = setup();
  const admin = viewerIn(null, { isAdmin: true });
  await list(admin, { departmentId: DEPARTMENT_B });
  await list(admin, {});
  assert.deepEqual(asked, [DEPARTMENT_B, null]);
});

test('without directory.manage: access.forbidden', async () => {
  const { list, asked } = setup(denyAll);
  const res = await list(viewerIn(DEPARTMENT_A), {});
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'access.forbidden');
  assert.deepEqual(asked, []);
});
