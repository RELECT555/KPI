import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEPARTMENT_A } from '../../../platform/extensions/testing/index.js';
import { brand, type JobTitleId, type UserId } from '../../../shared/ids/index.js';
import type { User } from '../domain/user.js';
import { makeGetMe } from './get-me.js';

const id = brand<UserId>('00000000-0000-4000-8000-0000000000f3');
const titleId = brand<JobTitleId>('00000000-0000-4000-8000-0000000000f4');

const employee: User = {
  id,
  email: 'e@example.test',
  displayName: 'E',
  role: 'employee',
  isAdmin: false,
  departmentId: DEPARTMENT_A,
  jobTitleId: titleId,
  authProvider: 'local',
  hasPassword: true,
  sessionEpoch: 0,
  deactivatedAt: null,
  version: 1,
};

const users = (found: User | null) => ({ findById: async () => found, findLocalCredentials: async () => null, bumpSessionEpoch: async () => {} });

test('shows the person with the names of the department and the job title', async () => {
  const asked: string[] = [];
  const getMe = makeGetMe({
    users: users(employee),
    departments: { find: async (d) => (asked.push(`department:${d}`), { id: d, name: 'Demo' }) },
    jobTitles: { find: async (d, t) => (asked.push(`title:${d}`), { id: t, departmentId: d, name: 'Аналитик' }) },
  });
  const res = await getMe(id);
  assert.ok(res.ok);
  assert.deepEqual(res.value.department, { id: DEPARTMENT_A, name: 'Demo' });
  assert.deepEqual(res.value.jobTitle, { id: titleId, name: 'Аналитик' });
  assert.equal(res.value.currentPeriod, null);
  assert.deepEqual(asked, [`department:${DEPARTMENT_A}`, `title:${DEPARTMENT_A}`]);
});

test('an administrator outside any department has no department, title or period, and no lookups are made', async () => {
  const admin: User = { ...employee, isAdmin: true, departmentId: null, jobTitleId: null };
  const getMe = makeGetMe({
    users: users(admin),
    departments: { find: async () => assert.fail('no department to read') },
    jobTitles: { find: async () => assert.fail('no title to read') },
    currentPeriod: { forDepartment: async () => assert.fail('no period without a department') },
  });
  const res = await getMe(id);
  assert.ok(res.ok);
  assert.equal(res.value.department, null);
  assert.equal(res.value.jobTitle, null);
});

test('the registered period reader fills currentPeriod', async () => {
  const getMe = makeGetMe({
    users: users(employee),
    departments: { find: async (d) => ({ id: d, name: 'Demo' }) },
    jobTitles: { find: async () => null },
    currentPeriod: {
      forDepartment: async () => ({ id: 'p', year: 2026, quarter: 4, title: 'Q4 2026', status: 'active', deadline: '2026-12-20' }),
    },
  });
  const res = await getMe(id);
  assert.ok(res.ok);
  assert.equal(res.value.currentPeriod?.title, 'Q4 2026');
});

test('a user that vanished is user.not_found', async () => {
  const getMe = makeGetMe({ users: users(null), departments: { find: async () => null }, jobTitles: { find: async () => null } });
  const res = await getMe(id);
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'user.not_found');
});
