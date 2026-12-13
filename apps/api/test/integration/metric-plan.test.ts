import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { as, buildWorld, startTestApp, tokenOf, withKey, type TestApp, type World } from './app.js';

let t: TestApp;
let world: World;
let manager: string;
let employee: string;
let foreign: string;

before(async () => {
  t = await startTestApp();
  world = await buildWorld(t);
  manager = await tokenOf(t, world.a.manager);
  employee = await tokenOf(t, world.a.employee);
  foreign = await tokenOf(t, world.b.manager);
});
after(async () => { await t?.stop(); });

test('empty plan, assignment, confirmed reset and publication use exactly the selected metrics', async () => {
  const get = (url: string, token = manager) => t.app.inject({ method: 'GET', url, headers: as(token) });
  const post = (url: string, payload: object) => t.app.inject({ method: 'POST', url, headers: withKey(manager), payload });
  const put = (url: string, payload: object, token = manager) => t.app.inject({ method: 'PUT', url, headers: as(token), payload });
  const patch = (url: string, payload: object) => t.app.inject({ method: 'PATCH', url, headers: as(manager), payload });
  const metric = async (title: string, jobTitleIds: string[] = []) => {
    const result = await post('/metrics', { title, description: '', jobTitleIds });
    assert.equal(result.statusCode, 201, result.body);
    const id = (result.json() as { id: string }).id;
    const criterion = await post(`/metrics/${id}/criteria`, { kind: 'fixed', title, weight: 10 });
    assert.equal(criterion.statusCode, 201, criterion.body);
    return id;
  };
  const a = await metric('Selected A');
  const b = await metric('Selected B');
  const c = await metric('Selected C');
  const analyst = world.a.jobTitleIds['Аналитик'];
  assert.ok(analyst);
  const otherTitle = await metric('Analysts only', [analyst]);
  const created = await post('/periods', { year: 2026, quarter: 1 });
  assert.equal(created.statusCode, 201, created.body);
  const period = created.json() as { id: string; version: number };
  const planUrl = `/periods/${period.id}/metrics`;
  const initial = await get(planUrl);
  assert.deepEqual(initial.json(), { version: 1, metrics: [] });
  assert.equal((await get(planUrl, foreign)).statusCode, 404);
  assert.equal((await get(planUrl, employee)).statusCode, 403);
  const invalid = await put(planUrl, { version: 1, metricIds: [world.b.id] });
  assert.equal(invalid.statusCode, 422);
  const added = await put(planUrl, { version: 1, metricIds: [a, b, c, otherTitle] });
  assert.equal(added.statusCode, 200, added.body);
  assert.equal((added.json() as { version: number }).version, 2);
  // Selecting metrics for the quarter gives nobody anything: the manager chooses per employee.
  const nothing = await get(`/periods/${period.id}/reviews/me`, employee);
  assert.equal(nothing.statusCode, 200, nothing.body);
  assert.deepEqual((nothing.json() as { metrics: unknown[] }).metrics, []);
  const team = await get(`/periods/${period.id}/reviews`);
  const reviewId = (team.json() as { reviewId: string }[])[0]!.reviewId;
  const outside = await metric('Outside the plan');
  const setMetrics = (metricIds: string[], version: number, confirmReset = false, token = manager) =>
    put(`/reviews/${reviewId}/metrics`, { version, metricIds, confirmReset }, token);
  const initialReview = (await get(`/reviews/${reviewId}`)).json() as { version: number; metricsEditable: boolean };
  assert.equal(initialReview.metricsEditable, true);
  const notInPlan = await setMetrics([a, outside], initialReview.version);
  assert.equal(notInPlan.statusCode, 422, notInPlan.body);
  assert.equal((notInPlan.json() as { code: string }).code, 'review.metrics_invalid');
  assert.equal((await setMetrics([a], initialReview.version, false, employee)).statusCode, 403);
  assert.equal((await setMetrics([a], initialReview.version, false, foreign)).statusCode, 404);
  const chosen = await setMetrics([a, b, c], initialReview.version);
  assert.equal(chosen.statusCode, 200, chosen.body);
  const own = await get(`/periods/${period.id}/reviews/me`, employee);
  assert.equal(own.statusCode, 200, own.body);
  assert.deepEqual((own.json() as { metrics: { id: string }[] }).metrics.map((m) => m.id).sort(), [a, b, c].sort());
  const readReview = async () => (await get(`/reviews/${reviewId}`)).json() as { version: number; status: string; metrics: { id: string; items: { id: string; managerScore: number | null }[] }[] };
  let review = await readReview();
  const saved = await patch(`/reviews/${reviewId}/scores`, { version: review.version, scores: review.metrics.flatMap((m) => m.items.map((item) => ({ itemId: item.id, score: m.id === a ? 100 : 0 }))) });
  assert.equal(saved.statusCode, 200, saved.body);
  const finished = await post(`/reviews/${reviewId}/finish`, { version: (saved.json() as { version: number }).version });
  assert.equal(finished.statusCode, 200, finished.body);
  const refused = await put(planUrl, { version: 2, metricIds: [a, otherTitle] });
  assert.equal(refused.statusCode, 409, refused.body);
  assert.equal((refused.json() as { code: string }).code, 'period.plan_reset_confirmation_required');
  assert.deepEqual((refused.json() as { meta: { affected: object } }).meta.affected, { employees: 1, reviews: 1, items: 2 });
  assert.equal((await readReview()).status, 'reviewed');
  const changed = await put(planUrl, { version: 2, metricIds: [a, otherTitle], confirmReset: true });
  assert.equal(changed.statusCode, 200, changed.body);
  review = await readReview();
  assert.equal(review.status, 'draft');
  assert.deepEqual(review.metrics.map((m) => m.id), [a]);
  assert.equal(review.metrics[0]?.items[0]?.managerScore, 100);
  const refinish = await post(`/reviews/${reviewId}/finish`, { version: review.version });
  assert.equal(refinish.statusCode, 200, refinish.body);
  const published = await post(`/periods/${period.id}/publish`, { version: 3 });
  assert.equal(published.statusCode, 200, published.body);
  const result = await get(`/periods/${period.id}/results/me`, employee);
  assert.equal(result.statusCode, 200, result.body);
  const body = result.json() as { total: number; perMetric: { metricId: string }[] };
  assert.equal(body.total, 10);
  assert.deepEqual(body.perMetric.map((m) => m.metricId), [a]);
  assert.equal((await put(planUrl, { version: 4, metricIds: [b] })).statusCode, 409);
  const frozen = await get(planUrl);
  assert.deepEqual((frozen.json() as { metrics: { id: string }[] }).metrics.map((m) => m.id).sort(), [a, otherTitle].sort());
  const { eq } = await import('drizzle-orm');
  const changes = await t.db.select().from(t.schema.recordChanges).where(eq(t.schema.recordChanges.recordId, period.id));
  assert.ok(changes.some((change) => change.kind === 'updated' && 'reset' in change.delta));
});

test('a failure in auditing rolls back the plan and answer reset together', async () => {
  const post = (url: string, payload: object) => t.app.inject({ method: 'POST', url, headers: withKey(foreign), payload });
  const metricResponse = await post('/metrics', { title: 'Rollback', description: '', jobTitleIds: [] });
  assert.equal(metricResponse.statusCode, 201, metricResponse.body);
  const metricId = (metricResponse.json() as { id: string }).id;
  assert.equal((await post(`/metrics/${metricId}/criteria`, { kind: 'fixed', title: 'Score', weight: 10 })).statusCode, 201);
  const created = await post('/periods', { year: 2026, quarter: 1 });
  const periodId = (created.json() as { id: string }).id;
  const planUrl = `/periods/${periodId}/metrics`;
  const select = await t.app.inject({ method: 'PUT', url: planUrl, headers: as(foreign), payload: { version: 1, metricIds: [metricId] } });
  assert.equal(select.statusCode, 200, select.body);
  const team = await t.app.inject({ method: 'GET', url: `/periods/${periodId}/reviews`, headers: as(foreign) });
  const reviewId = (team.json() as { reviewId: string }[])[0]!.reviewId;
  const fetchReview = () => t.app.inject({ method: 'GET', url: `/reviews/${reviewId}`, headers: as(foreign) });
  const chosen = await t.app.inject({ method: 'PUT', url: `/reviews/${reviewId}/metrics`, headers: as(foreign), payload: { version: 1, metricIds: [metricId] } });
  assert.equal(chosen.statusCode, 200, chosen.body);
  const review = (await fetchReview()).json() as { version: number; metrics: { items: { id: string }[] }[] };
  const saved = await t.app.inject({ method: 'PATCH', url: `/reviews/${reviewId}/scores`, headers: as(foreign), payload: { version: review.version, scores: [{ itemId: review.metrics[0]!.items[0]!.id, score: 50 }] } });
  assert.equal(saved.statusCode, 200, saved.body);

  const { brand } = await import('../../src/shared/ids/index.js');
  const { allowAll, fixedClock, viewerIn } = await import('../../src/platform/extensions/testing/index.js');
  const { withUnitOfWork } = await import('../../src/platform/unit-of-work/index.js');
  const { DrizzlePeriodRepository } = await import('../../src/modules/periods/periods-module.js');
  const { makeReadPeriods } = await import('../../src/modules/periods/application/read-periods.js');
  const { makeUpdateMetricPlan } = await import('../../src/modules/periods/application/metric-plan.js');
  const { buildAssignedMetricsReader, DrizzleMetricRepository } = await import('../../src/modules/metrics/metrics-module.js');
  const { buildPeriodPlanChangeListener, DrizzleReviewRepository } = await import('../../src/modules/reviews/reviews-module.js');
  const periods = new DrizzlePeriodRepository();
  const metrics = buildAssignedMetricsReader(new DrizzleMetricRepository());
  const clock = fixedClock();
  const changePlan = makeUpdateMetricPlan({
    periods,
    catalog: (departmentId, tx) => metrics.listForDepartment(departmentId, undefined, tx),
    publishedMetrics: async () => null,
    resetListener: () => buildPeriodPlanChangeListener({ reviews: new DrizzleReviewRepository(), periods: makeReadPeriods({ periods }), metrics, clock }),
    checker: allowAll,
    recorder: { recordInTx: async () => { throw new Error('audit failed'); } },
    runInTx: withUnitOfWork,
    clock,
  });
  await assert.rejects(changePlan(viewerIn(brand(world.b.id)), brand(periodId), { version: 2, metricIds: [], confirmReset: true }), /audit failed/);
  const plan = await t.app.inject({ method: 'GET', url: planUrl, headers: as(foreign) });
  assert.deepEqual((plan.json() as { metrics: { id: string }[] }).metrics.map((m) => m.id), [metricId]);
  const unchanged = (await fetchReview()).json() as { version: number; metrics: { items: { managerScore: number | null }[] }[] };
  assert.equal(unchanged.version, (saved.json() as { version: number }).version);
  assert.equal(unchanged.metrics[0]?.items[0]?.managerScore, 50);

  const second = await post('/metrics', { title: 'Concurrent addition', description: '', jobTitleIds: [] });
  assert.equal(second.statusCode, 201, second.body);
  const secondId = (second.json() as { id: string }).id;
  const concurrent = await Promise.all([
    t.app.inject({ method: 'PUT', url: planUrl, headers: as(foreign), payload: { version: 2, metricIds: [], confirmReset: true } }),
    t.app.inject({ method: 'PUT', url: planUrl, headers: as(foreign), payload: { version: 2, metricIds: [metricId, secondId], confirmReset: true } }),
  ]);
  assert.deepEqual(concurrent.map((response) => response.statusCode).sort(), [200, 409]);
  const conflict = concurrent.find((response) => response.statusCode === 409);
  assert.equal((conflict?.json() as { code: string }).code, 'period.version_conflict');
});

test('a quarter without a plan follows the job title; its first plan hands every review what the title implied', async () => {
  const { eq } = await import('drizzle-orm');
  const get = (url: string) => t.app.inject({ method: 'GET', url, headers: as(foreign) });
  const put = (url: string, payload: object) => t.app.inject({ method: 'PUT', url, headers: as(foreign), payload });
  const [period] = await t.db.select().from(t.schema.periods).where(eq(t.schema.periods.departmentId, world.b.id));
  assert.ok(period);
  // Back to the state of a quarter created before plans: no plan, no chosen metrics.
  await t.db.delete(t.schema.periodMetrics).where(eq(t.schema.periodMetrics.periodId, period.id));
  await t.db.update(t.schema.periods).set({ legacyMetricPlan: true }).where(eq(t.schema.periods.id, period.id));
  const team = await get(`/periods/${period.id}/reviews`);
  const reviewId = (team.json() as { reviewId: string }[])[0]!.reviewId;
  await t.db.delete(t.schema.reviewMetrics);
  const view = (await get(`/reviews/${reviewId}`)).json() as { version: number; metricsEditable: boolean; metrics: { id: string }[] };
  assert.equal(view.metricsEditable, false);
  assert.ok(view.metrics.length > 0, 'the job title still decides in a quarter without a plan');
  const refused = await put(`/reviews/${reviewId}/metrics`, { version: view.version, metricIds: [] });
  assert.equal(refused.statusCode, 409, refused.body);
  assert.equal((refused.json() as { code: string }).code, 'review.metrics_not_editable');

  // The first plan converts the quarter: each review keeps what its job title gave it, inside the plan.
  const keep = view.metrics[0]!.id;
  const plan = await get(`/periods/${period.id}/metrics`);
  const converted = await put(`/periods/${period.id}/metrics`, { version: (plan.json() as { version: number }).version, metricIds: [keep], confirmReset: true });
  assert.equal(converted.statusCode, 200, converted.body);
  const after = (await get(`/reviews/${reviewId}`)).json() as { metricsEditable: boolean; metrics: { id: string }[] };
  assert.equal(after.metricsEditable, true);
  assert.deepEqual(after.metrics.map((m) => m.id), [keep]);
});
