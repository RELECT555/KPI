import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allow, DEPARTMENT_A, DEPARTMENT_B, denyAll, viewerIn } from '../../../platform/extensions/testing/index.js';
import { DIRECTORY_READ } from './extensions/actions.js';
import { makeListJobTitles } from './list-job-titles.js';
import { makeListProjects } from './list-projects.js';
import { fakeJobTitleRepository, jobTitle } from './repository-fake.js';

test('INV-1: a manager lists their own department even when another id is passed', async () => {
  const asked: string[] = [];
  const list = makeListJobTitles({
    jobTitles: fakeJobTitleRepository({
      listInDepartment: async (d) => (asked.push(d), [jobTitle('a', d)]),
    }),
    checker: allow(DIRECTORY_READ),
  });
  const res = await list(viewerIn(DEPARTMENT_A), { departmentId: DEPARTMENT_B });
  assert.ok(res.ok);
  assert.deepEqual(asked, [DEPARTMENT_A]);
});

test('an administrator reads the department they name; with none the list is empty without a query', async () => {
  const asked: string[] = [];
  const list = makeListJobTitles({
    jobTitles: fakeJobTitleRepository({ listInDepartment: async (d) => (asked.push(d), []) }),
    checker: allow(DIRECTORY_READ),
  });
  const admin = viewerIn(null, { isAdmin: true });
  await list(admin, { departmentId: DEPARTMENT_B });
  const none = await list(admin, {});
  assert.deepEqual(asked, [DEPARTMENT_B]);
  assert.ok(none.ok && none.value.length === 0);
});

test('without directory.read both lists refuse with access.forbidden', async () => {
  const a = await makeListJobTitles({ jobTitles: fakeJobTitleRepository(), checker: denyAll })(viewerIn(DEPARTMENT_A), {});
  const b = await makeListProjects({ projects: { listInDepartment: async () => [] }, checker: denyAll })(viewerIn(DEPARTMENT_A), {});
  assert.ok(!a.ok && !b.ok);
  assert.equal(a.error.code, 'access.forbidden');
  assert.equal(b.error.code, 'access.forbidden');
});
