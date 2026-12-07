import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allow, DEPARTMENT_A, denyAll, viewerIn } from '../../../platform/extensions/testing/index.js';
import type { Role } from '../domain/user.js';
import { RESULTS_READ_DEPARTMENT } from './extensions/actions.js';
import { makeListUsers } from './list-users.js';
import { employee, fakeAccountRepository } from './repository-fake.js';

test('INV-1: the department is the viewer\'s own, the role filter is passed through', async () => {
  const asked: Array<{ department: string; role?: Role }> = [];
  const list = makeListUsers({
    accounts: fakeAccountRepository({
      listInDepartment: async (department, filter) => (asked.push({ department, ...filter }), [{ user: employee(1), avatar: null }]),
    }),
    checker: allow(RESULTS_READ_DEPARTMENT),
  });
  const res = await list(viewerIn(DEPARTMENT_A), { role: 'employee' });
  assert.ok(res.ok);
  assert.equal(res.value.length, 1);
  assert.deepEqual(asked, [{ department: DEPARTMENT_A, role: 'employee' }]);
});

test('each person comes with the picture the repository found for them, or without one', async () => {
  const picture = 'data:image/png;base64,iVBORw0KGgo=';
  const list = makeListUsers({
    accounts: fakeAccountRepository({
      listInDepartment: async () => [
        { user: employee(1), avatar: picture },
        { user: employee(2), avatar: null },
      ],
    }),
    checker: allow(RESULTS_READ_DEPARTMENT),
  });
  const res = await list(viewerIn(DEPARTMENT_A), {});
  assert.ok(res.ok);
  assert.deepEqual(
    res.value.map((entry) => [entry.user.id, entry.avatar]),
    [
      [employee(1).id, picture],
      [employee(2).id, null],
    ],
  );
});

test('without results.read.department: access.forbidden, nothing is read', async () => {
  const list = makeListUsers({ accounts: fakeAccountRepository(), checker: denyAll });
  const res = await list(viewerIn(DEPARTMENT_A), {});
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'access.forbidden');
});

test('a viewer outside any department reaches no one, even with the action', async () => {
  const list = makeListUsers({ accounts: fakeAccountRepository(), checker: allow(RESULTS_READ_DEPARTMENT) });
  const res = await list(viewerIn(null, { isAdmin: true }), {});
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'access.forbidden');
});
