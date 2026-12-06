import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEPARTMENT_A, viewerIn } from '../../../platform/extensions/testing/index.js';
import { makeGetMyDepartment } from './get-my-department.js';
import { department, fakeDepartmentRepository } from './repository-fake.js';

test('reads only the department of the viewer', async () => {
  const asked: string[] = [];
  const get = makeGetMyDepartment({
    departments: fakeDepartmentRepository({ find: async (id) => (asked.push(id), department(id)) }),
  });
  const res = await get(viewerIn(DEPARTMENT_A));
  assert.ok(res.ok);
  assert.deepEqual(asked, [DEPARTMENT_A]);
});

test('an administrator outside any department gets department.not_found without a query', async () => {
  const get = makeGetMyDepartment({ departments: fakeDepartmentRepository() });
  const res = await get(viewerIn(null, { isAdmin: true }));
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'department.not_found');
});
