import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEPARTMENT_A } from '../../../../platform/extensions/testing/index.js';
import { brand, type JobTitleId, type PeriodId, type UserId } from '../../../../shared/ids/index.js';
import { fakePeriodRepository, period } from '../repository-fake.js';
import { makeJobTitleChangeListener } from './job-title-change.js';

const tx = undefined as never;
const periodId = brand<PeriodId>('00000000-0000-4000-8000-0000000000c1');
const change = {
  departmentId: DEPARTMENT_A,
  employeeId: brand<UserId>('00000000-0000-4000-8000-0000000000e1'),
  fromJobTitleId: brand<JobTitleId>('00000000-0000-4000-8000-0000000000d1'),
  toJobTitleId: brand<JobTitleId>('00000000-0000-4000-8000-0000000000d2'),
};

test('the participant of the active quarter moves to the new title; periods resets nothing', async () => {
  const moved: string[] = [];
  const listener = makeJobTitleChangeListener({
    periods: fakePeriodRepository({
      lockActive: async (d) => period(periodId, d),
      setParticipantJobTitle: async (p, e, t) => (moved.push(`${p}:${e}:${t}`), true),
    }),
  });
  assert.deepEqual(await listener.applyInTx(tx, change), { employees: 0, reviews: 0, items: 0 });
  assert.deepEqual(moved, [`${periodId}:${change.employeeId}:${change.toJobTitleId}`]);
});

test('Q-K15: with no active quarter nothing is touched', async () => {
  const listener = makeJobTitleChangeListener({
    periods: fakePeriodRepository({
      lockActive: async () => null,
      setParticipantJobTitle: async () => assert.fail('no quarter to change'),
    }),
  });
  assert.deepEqual(await listener.applyInTx(tx, change), { employees: 0, reviews: 0, items: 0 });
});

test('the preview reads nothing and reports nothing to confirm', async () => {
  const listener = makeJobTitleChangeListener({ periods: fakePeriodRepository() });
  assert.deepEqual(await listener.previewInTx(tx, change), { employees: 0, reviews: 0, items: 0 });
});
