import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allow, DEPARTMENT_A, DEPARTMENT_B, denyAll, viewerIn } from '../../../platform/extensions/testing/index.js';
import { brand, type PeriodId } from '../../../shared/ids/index.js';
import { PERIOD_READ } from './extensions/actions.js';
import { makeGetCurrentPeriod } from './get-current-period.js';
import { makeGetPeriod } from './get-period.js';
import { makeListPeriods } from './list-periods.js';
import { fakePeriodRepository, period } from './repository-fake.js';

const id = brand<PeriodId>('00000000-0000-4000-8000-0000000000c1');
const viewer = viewerIn(DEPARTMENT_A);

test('list: asks the viewer department only; no department, nothing', async () => {
  const asked: string[] = [];
  const periods = fakePeriodRepository({ listInDepartment: async (d) => (asked.push(d), [period(id, d)]) });
  const list = makeListPeriods({ periods, checker: allow(PERIOD_READ) });
  assert.ok((await list(viewer)).ok);
  assert.deepEqual(asked, [DEPARTMENT_A]);
  const none = await list(viewerIn(null, { isAdmin: true }));
  assert.ok(none.ok);
  assert.deepEqual(none.value, []);
});

test('INV-1: a quarter of another department is the same period.not_found as an unknown one', async () => {
  const periods = fakePeriodRepository({
    findInDepartment: async (d, pid) => (d === DEPARTMENT_B ? period(pid, d) : null),
  });
  const get = makeGetPeriod({ periods, checker: allow(PERIOD_READ) });
  const res = await get(viewer, id);
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'period.not_found');
});

test('current: found, or period.not_found when there are no quarters yet', async () => {
  const found = makeGetCurrentPeriod({
    periods: fakePeriodRepository({ currentInDepartment: async (d) => period(id, d) }),
    checker: allow(PERIOD_READ),
  });
  assert.ok((await found(viewer)).ok);
  const none = makeGetCurrentPeriod({
    periods: fakePeriodRepository({ currentInDepartment: async () => null }),
    checker: allow(PERIOD_READ),
  });
  const res = await none(viewer);
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'period.not_found');
});

test('without period.read every read is access.forbidden', async () => {
  const periods = fakePeriodRepository();
  for (const res of [
    await makeListPeriods({ periods, checker: denyAll })(viewer),
    await makeGetPeriod({ periods, checker: denyAll })(viewer, id),
    await makeGetCurrentPeriod({ periods, checker: denyAll })(viewer),
  ]) {
    assert.ok(!res.ok);
    assert.equal(res.error.code, 'access.forbidden');
  }
});
