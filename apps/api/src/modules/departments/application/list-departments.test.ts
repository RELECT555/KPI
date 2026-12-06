import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allow, denyAll, viewerIn } from '../../../platform/extensions/testing/index.js';
import { USER_MANAGE } from '../ports/index.js';
import { makeListDepartments } from './list-departments.js';
import { department, fakeDepartmentRepository } from './repository-fake.js';

const departments = fakeDepartmentRepository({ listAll: async () => [department('a'), department('b')] });

test('lists every department for user.manage', async () => {
  const res = await makeListDepartments({ departments, checker: allow(USER_MANAGE) })(viewerIn(null, { isAdmin: true }));
  assert.ok(res.ok);
  assert.equal(res.value.length, 2);
});

test('without user.manage: access.forbidden, the list is not read', async () => {
  const res = await makeListDepartments({ departments: fakeDepartmentRepository(), checker: denyAll })(viewerIn(null));
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'access.forbidden');
});
