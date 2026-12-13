import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allow, denyAll, fixedClock, passthroughTx, recordingRecorder, viewerIn } from '../../../platform/extensions/testing/index.js';
import { brand, type MetricId } from '../../../shared/ids/index.js';
import { ok } from '../../../shared/result/index.js';
import type { PeriodDto } from '../../periods/ports/index.js';
import { REVIEW_SCORE } from './extensions/actions.js';
import { fixedCriterion, ids, memoryReviewRepository, metricDto, periodDto, review, row } from './repository-fake.js';
import { makeSetReviewMetrics } from './set-review-metrics.js';

const manager = viewerIn(ids.department, { id: ids.manager });
const quality = metricDto([fixedCriterion(ids.fixedA, 60)]);
const speed = metricDto([fixedCriterion(ids.fixedB, 40, { metricId: brand<MetricId>('00000000-0000-4000-8000-0000000000b2') })], {
  id: brand<MetricId>('00000000-0000-4000-8000-0000000000b2'),
  title: 'Speed',
});

function world(opts: { period?: Partial<PeriodDto>; record?: ReturnType<typeof review> } = {}) {
  const reviews = memoryReviewRepository([opts.record ?? review()]);
  const period = periodDto({ legacyMetricPlan: false, ...opts.period });
  const recorder = recordingRecorder();
  const criteriaOf = new Map<string, string[]>([
    [quality.id, [ids.fixedA]],
    [speed.id, [ids.fixedB]],
  ]);
  const deps = {
    reviews,
    periods: { find: async () => period, current: async () => period, participants: async () => [{ employeeId: ids.employee, jobTitleId: ids.jobTitle }] },
    periodWrites: { lockForWriteInTx: async () => ok(period) } as never,
    metrics: {
      forJobTitle: async () => [],
      listForDepartment: async () => [quality, speed],
      criterionIdsOf: async (_d: unknown, id: string) => (criteriaOf.get(id) ?? []) as never,
    },
    projects: { exists: async () => true, namesOf: async () => [] },
    employees: { findMany: async () => [{ id: ids.employee, displayName: 'Ada', version: 1 }] },
    jobTitles: { find: async () => ({ id: ids.jobTitle, departmentId: ids.department, name: 'Dev' }) },
    checker: allow(REVIEW_SCORE),
    recorder,
    runInTx: passthroughTx,
    clock: fixedClock(),
  };
  return { deps: deps as never, reviews, recorder };
}

const input = (metricIds: string[], confirmReset = false) => ({ version: 1, metricIds, confirmReset });

test('the manager gives an employee metrics of the plan: the sheet shows them, the version moves, the history gets a row', async () => {
  const w = world();
  const res = await makeSetReviewMetrics(w.deps)(manager, ids.review, input([quality.id, speed.id]));
  assert.ok(res.ok, JSON.stringify(!res.ok && res.error));
  assert.deepEqual(res.value.metrics.map((m) => m.id).sort(), [quality.id, speed.id].sort());
  assert.equal(res.value.metricsEditable, true);
  assert.equal(res.value.version, 2);
  assert.deepEqual([...(w.reviews.state.get(ids.review)?.metricIds ?? [])].sort(), [quality.id, speed.id].sort());
  assert.equal(w.recorder.changes[0]?.recordType, 'review');
});

test('a metric outside the plan is review.metrics_invalid, nothing is written', async () => {
  const w = world();
  const res = await makeSetReviewMetrics(w.deps)(manager, ids.review, input(['00000000-0000-4000-8000-0000000000ff']));
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'review.metrics_invalid');
  assert.ok(!w.reviews.trace.includes('setMetrics'));
});

test('a quarter without a plan follows the job title: review.metrics_not_editable', async () => {
  const w = world({ period: { legacyMetricPlan: true } });
  const res = await makeSetReviewMetrics(w.deps)(manager, ids.review, input([quality.id]));
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'review.metrics_not_editable');
});

test('taking away a metric that holds answers needs confirmReset (INV-8); confirmed, its answers go and the review returns to draft', async () => {
  const record = { ...review({ status: 'submitted', submittedAt: new Date() }, [row('item-a', ids.fixedA, { selfScore: 80 }), row('item-b', ids.fixedB, { selfScore: 70 })]), metricIds: [quality.id, speed.id] };
  const w = world({ record });
  const refused = await makeSetReviewMetrics(w.deps)(manager, ids.review, input([speed.id]));
  assert.ok(!refused.ok);
  assert.equal(refused.error.code, 'review.metrics_reset_confirmation_required');
  assert.deepEqual(refused.error.context, { affected: { reviews: 1, items: 1 } });
  assert.deepEqual(w.reviews.state.get(ids.review)?.items.length, 2, 'nothing was dropped');

  const done = await makeSetReviewMetrics(w.deps)(manager, ids.review, input([speed.id], true));
  assert.ok(done.ok, JSON.stringify(!done.ok && done.error));
  assert.deepEqual(w.reviews.state.get(ids.review)?.items.map((i) => i.id), ['item-b']);
  assert.equal(done.value.status, 'draft');
});

test('adding a metric to a draft review with no answers needs no confirmation', async () => {
  const w = world({ record: { ...review(), metricIds: [quality.id] } });
  const res = await makeSetReviewMetrics(w.deps)(manager, ids.review, input([quality.id, speed.id]));
  assert.ok(res.ok);
});

test('without review.score → access.forbidden', async () => {
  const w = world();
  const res = await makeSetReviewMetrics({ ...(w.deps as object), checker: denyAll } as never)(manager, ids.review, input([]));
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'access.forbidden');
});
