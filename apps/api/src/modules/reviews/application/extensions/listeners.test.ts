import assert from 'node:assert/strict';
import { test } from 'node:test';
import { counterIds, fixedClock } from '../../../../platform/extensions/testing/index.js';
import { brand, type CriterionId, type JobTitleId } from '../../../../shared/ids/index.js';
import { ids, memoryReviewRepository, periodDto, review, row } from '../repository-fake.js';
import { makeJobTitleReset } from './job-title-reset.js';
import { makeMetricReset } from './metric-reset.js';
import { makeReviewsForParticipants } from './period-participants.js';

const tx = undefined as never;
const analyst = brand<JobTitleId>('00000000-0000-4000-8000-0000000000f2');
const other = brand<CriterionId>('00000000-0000-4000-8000-0000000000c9');

test('a new quarter: every participant gets an empty draft review, once (re-running changes nothing)', async () => {
  const reviews = memoryReviewRepository([]);
  const listener = makeReviewsForParticipants({ reviews, ids: counterIds(), clock: fixedClock() });
  const participants = [
    { employeeId: ids.employee, jobTitleId: ids.jobTitle },
    { employeeId: ids.otherEmployee, jobTitleId: analyst },
  ];
  await listener.onParticipantsAddedInTx(tx, { id: ids.period, departmentId: ids.department }, participants);
  await listener.onParticipantsAddedInTx(tx, { id: ids.period, departmentId: ids.department }, participants);
  const all = [...reviews.state.values()];
  assert.equal(all.length, 2);
  assert.ok(all.every((r) => r.header.status === 'draft' && r.header.version === 1 && r.header.departmentId === ids.department && r.items.length === 0));
});

function metricReset(published = false) {
  const reviews = memoryReviewRepository([
    review({ status: 'reviewed', reviewedAt: new Date() }, [row('i1', ids.fixedA, { managerScore: 90 }), row('i2', other, { managerScore: 10 })]),
  ]);
  const listener = makeMetricReset({
    reviews,
    periods: {
      find: async () => null,
      current: async () => periodDto({ status: published ? 'published' : 'active' }),
      participants: async () => [{ employeeId: ids.employee, jobTitleId: ids.jobTitle }],
    },
    metrics: { forJobTitle: async () => [], listForDepartment: async () => [], criterionIdsOf: async () => [ids.fixedA, ids.fixedB] },
    clock: fixedClock(),
  });
  return { reviews, listener };
}

const scope = (o: Partial<Parameters<ReturnType<typeof makeMetricReset>['previewResetInTx']>[1]> = {}) => ({
  departmentId: ids.department,
  metricId: ids.metric,
  criterionIds: null,
  employees: { kind: 'all' as const },
  ...o,
});

test('INV-8: the preview counts what the reset drops and writes nothing; the apply drops the metric\'s answers only and sends the review to draft', async () => {
  const { reviews, listener } = metricReset();
  const impact = await listener.previewResetInTx(tx, scope());
  assert.deepEqual(impact, { employees: 1, reviews: 1, items: 1 });
  assert.equal(reviews.state.get(ids.review)?.items.length, 2, 'the preview wrote nothing');

  const applied = await listener.applyResetInTx(tx, scope());
  assert.deepEqual(applied, impact, 'the apply reports what the preview promised');
  const after = reviews.state.get(ids.review);
  assert.equal(after?.header.status, 'draft');
  assert.deepEqual(after?.items.map((i) => i.id), ['i2'], 'another metric keeps its answers');
});

test('the reset is limited to the employees the scope names (by job title) and to the given criteria', async () => {
  const { listener } = metricReset();
  assert.deepEqual(await listener.previewResetInTx(tx, scope({ employees: { kind: 'only', jobTitleIds: [analyst] } })), { employees: 0, reviews: 0, items: 0 });
  assert.deepEqual(await listener.previewResetInTx(tx, scope({ employees: { kind: 'except', jobTitleIds: [analyst] } })), { employees: 1, reviews: 1, items: 1 });
  assert.equal((await listener.previewResetInTx(tx, scope({ criterionIds: [ids.fixedB] }))).items, 0);
});

test('INV-2: with no active quarter (the latest is published) the listener does nothing', async () => {
  const { reviews, listener } = metricReset(true);
  assert.deepEqual(await listener.applyResetInTx(tx, scope()), { employees: 0, reviews: 0, items: 0 });
  assert.equal(reviews.state.get(ids.review)?.header.status, 'reviewed');
});

test('a job-title change resets only in an active quarter', async () => {
  const calls: string[] = [];
  const reviews = { ...memoryReviewRepository([]), withTx: () => reviews, previewScoreReset: async () => (calls.push('preview'), { employees: 1, reviews: 1, items: 4 }), applyScoreReset: async () => (calls.push('apply'), { employees: 1, reviews: 1, items: 4 }) };
  const change = { departmentId: ids.department, employeeId: ids.employee, fromJobTitleId: ids.jobTitle, toJobTitleId: analyst };
  const periods = (status: 'active' | 'published') => ({ find: async () => null, current: async () => periodDto({ status }), participants: async () => [] });

  const active = makeJobTitleReset({ reviews, periods: periods('active'), clock: fixedClock() });
  assert.deepEqual(await active.previewInTx(tx, change), { employees: 1, reviews: 1, items: 4 });
  assert.deepEqual(await active.applyInTx(tx, change), { employees: 1, reviews: 1, items: 4 });
  const published = makeJobTitleReset({ reviews, periods: periods('published'), clock: fixedClock() });
  assert.deepEqual(await published.applyInTx(tx, change), { employees: 0, reviews: 0, items: 0 });
  assert.deepEqual(calls, ['preview', 'apply']);
});
