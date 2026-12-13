import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import type { MetricChangeListener, MetricResetScope, ResetImpact, Viewer } from '../../src/platform/extensions/index.js';
import type { DepartmentId, MetricId, UserId } from '../../src/shared/ids/index.js';
import { as, buildWorld, startTestApp, tokenOf, withKey, type TestApp, type World } from './app.js';

// Phase 3 "done" on a real database: the metrics board of a department end to
// end, INV-1 through children (a criterion of another department is a plain
// 404), INV-2 (`period.locked`), INV-5/6/7, and INV-8 — a change that resets
// answers needs `confirmReset` and is atomic with the reset.
let t: TestApp;
let world: World;
let tokens: { managerA: string; managerB: string; employeeA: string; admin: string };

before(async () => {
  t = await startTestApp();
  world = await buildWorld(t);
  tokens = {
    managerA: await tokenOf(t, world.a.manager),
    managerB: await tokenOf(t, world.b.manager),
    employeeA: await tokenOf(t, world.a.employee),
    admin: await tokenOf(t, world.admin.email),
  };
});

after(async () => {
  await t?.stop();
});

type Res = Awaited<ReturnType<TestApp['app']['inject']>>;
const get = (url: string, token: string) => t.app.inject({ method: 'GET', url, headers: as(token) });
const post = (url: string, token: string, payload: unknown, key?: string) =>
  t.app.inject({ method: 'POST', url, headers: withKey(token, key), payload: payload as object });
const patch = (url: string, token: string, payload: unknown) =>
  t.app.inject({ method: 'PATCH', url, headers: as(token), payload: payload as object });
const del = (url: string, token: string) => t.app.inject({ method: 'DELETE', url, headers: as(token) });

const sameAnswer = (x: Res, y: Res) => {
  const strip = (r: Res) => ({ status: r.statusCode, body: { ...(r.json() as Record<string, unknown>), meta: {} } });
  assert.deepEqual(strip(x), strip(y));
};

const createMetric = async (token: string, title: string, jobTitleIds: string[] = []) => {
  const res = await post('/metrics', token, { title, description: '', jobTitleIds });
  assert.equal(res.statusCode, 201, res.body);
  return res.json() as { id: string; version: number; jobTitleIds: string[]; criteria: { id: string }[] };
};

const fixed = (token: string, metricId: string, title: string, weight: number) =>
  post(`/metrics/${metricId}/criteria`, token, { kind: 'fixed', title, weight });

let metricA = '';
let criterionA = '';

test('an empty board: no metrics, the summary is "remaining 100"', async () => {
  assert.deepEqual((await get('/metrics', tokens.managerA)).json(), []);
  const summary = (await get('/metrics/summary', tokens.managerA)).json();
  assert.deepEqual(summary, { fixedCount: 0, manualCount: 0, fixedWeightTotal: 0, remaining: 100, excess: 0, status: 'remaining' });
});

test('a manager creates a metric for the whole team and a fixed criterion; the summary follows', async () => {
  const metric = await createMetric(tokens.managerA, 'Delivery');
  metricA = metric.id;
  assert.equal(metric.version, 1);
  assert.deepEqual(metric.jobTitleIds, []);

  const res = await fixed(tokens.managerA, metricA, 'On time', 40);
  assert.equal(res.statusCode, 201, res.body);
  const criterion = res.json();
  criterionA = criterion.id;
  assert.deepEqual(
    { kind: criterion.kind, weight: criterion.weight, source: criterion.source, weights: criterion.weights, position: criterion.position },
    { kind: 'fixed', weight: 40, source: null, weights: null, position: 1 },
  );

  const summary = (await get('/metrics/summary', tokens.managerA)).json();
  assert.equal(summary.fixedWeightTotal, 40);
  assert.equal(summary.remaining, 60);
  assert.equal(summary.status, 'remaining');
});

test('a manual criterion copies the department scale at creation; a later scale change does not touch it', async () => {
  const scale = (await get('/weight-scale', tokens.managerA)).json() as { s: number; m: number; l: number; version: number };
  const res = await post(`/metrics/${metricA}/criteria`, tokens.managerA, { kind: 'manual', title: 'Projects', source: 'projects' });
  assert.equal(res.statusCode, 201, res.body);
  const manual = res.json();
  assert.deepEqual(manual.weights, { s: scale.s, m: scale.m, l: scale.l });
  assert.equal(manual.weight, null);
  assert.equal(manual.position, 2);

  const changed = await t.app.inject({
    method: 'PUT',
    url: '/weight-scale',
    headers: as(tokens.managerA),
    payload: { s: scale.s, m: scale.m, l: scale.l + 1, version: scale.version },
  });
  assert.equal(changed.statusCode, 200, changed.body);
  const after = ((await get(`/metrics/${metricA}`, tokens.managerA)).json() as { criteria: { id: string; weights: unknown }[] }).criteria;
  assert.deepEqual(after.find((c) => c.id === manual.id)?.weights, { s: scale.s, m: scale.m, l: scale.l }, 'the copy stays');

  // With a manual criterion the 100% rule is not required.
  assert.equal((await get('/metrics/summary', tokens.managerA)).json().status, 'not_required');
});

test('criteria come back in display order; reorder rewrites it and bumps the metric version', async () => {
  const before = (await get(`/metrics/${metricA}`, tokens.managerA)).json() as { version: number; criteria: { id: string }[] };
  const ids = before.criteria.map((c) => c.id).reverse();
  const res = await post(`/metrics/${metricA}/criteria/reorder`, tokens.managerA, { ids, version: before.version });
  assert.equal(res.statusCode, 200, res.body);
  const body = res.json() as { version: number; criteria: { id: string; position: number }[] };
  assert.deepEqual(body.criteria.map((c) => c.id), ids);
  assert.equal(body.version, before.version + 1);

  const stale = await post(`/metrics/${metricA}/criteria/reorder`, tokens.managerA, { ids, version: before.version });
  assert.equal(stale.statusCode, 409);
  assert.equal(stale.json().code, 'metric.version_conflict');

  const partial = await post(`/metrics/${metricA}/criteria/reorder`, tokens.managerA, { ids: ids.slice(1), version: body.version });
  assert.equal(partial.statusCode, 422, 'a list that is not exactly the criteria is refused');
});

test('INV-5: a stale version is 409 with currentVersion in meta, a fresh one wins', async () => {
  const current = (await get(`/metrics/${metricA}`, tokens.managerA)).json() as { version: number };
  const ok = await patch(`/metrics/${metricA}`, tokens.managerA, { version: current.version, title: 'Delivery 2' });
  assert.equal(ok.statusCode, 200, ok.body);
  assert.equal(ok.json().version, current.version + 1);

  const stale = await patch(`/metrics/${metricA}`, tokens.managerA, { version: current.version, title: 'Lost update' });
  assert.equal(stale.statusCode, 409);
  assert.equal(stale.json().code, 'metric.version_conflict');
  assert.equal(stale.json().meta.currentVersion, current.version + 1);

  const crit = (await get(`/metrics/${metricA}`, tokens.managerA)).json() as { criteria: { id: string; version: number }[] };
  const c = crit.criteria[0]!;
  const bad = await patch(`/criteria/${c.id}`, tokens.managerA, { version: c.version + 5, title: 'x' });
  assert.equal(bad.statusCode, 409);
  assert.equal(bad.json().code, 'criterion.version_conflict');
});

test('validation: weight range and precision, empty title, a foreign job title and project are 422', async () => {
  const range = await fixed(tokens.managerA, metricA, 'Too heavy', 101);
  assert.equal(range.statusCode, 422);
  assert.equal(range.json().code, 'validation.invalid');
  assert.deepEqual({ field: range.json().meta.field, rule: range.json().meta.rule }, { field: 'weight', rule: 'range' });
  assert.equal((await fixed(tokens.managerA, metricA, 'Too fine', 10.0001)).json().meta.rule, 'precision');
  assert.equal((await fixed(tokens.managerA, metricA, '   ', 10)).statusCode, 422);

  const foreignTitle = world.b.jobTitleIds['Аналитик'] ?? '';
  const job = await post('/metrics', tokens.managerA, { title: 'Foreign title', jobTitleIds: [foreignTitle] });
  assert.equal(job.statusCode, 422);
  assert.equal(job.json().code, 'metric.job_title_unknown');

  const noProject = await post(`/metrics/${metricA}/criteria`, tokens.managerA, {
    kind: 'fixed',
    title: 'Ghost project',
    weight: 5,
    projectId: randomUUID(),
  });
  assert.equal(noProject.statusCode, 422);
  assert.equal(noProject.json().code, 'criterion.project_not_found');
});

test('the database itself refuses a malformed criterion: a fixed one without a weight, a manual one with a descending scale', async () => {
  const { sql } = await import('drizzle-orm');
  const cause = (name: RegExp) => (e: unknown) => name.test(String((e as { cause?: unknown }).cause));
  await assert.rejects(
    () => t.db.execute(sql`insert into criteria (metric_id, kind, title, position) values (${metricA}, 'fixed', 'No weight', 99)`),
    cause(/criteria_fixed_check/),
  );
  await assert.rejects(
    () =>
      t.db.execute(sql`
        insert into criteria (metric_id, kind, title, position, source, weight_s, weight_m, weight_l)
        values (${metricA}, 'manual', 'Bad scale', 99, 'free', 3, 2, 1)`),
    cause(/criteria_manual_check/),
  );
});

test('INV-7: every change is in record_changes with the department; a no-op patch writes nothing', async () => {
  const { and, eq } = await import('drizzle-orm');
  const rows = await t.db
    .select()
    .from(t.schema.recordChanges)
    .where(and(eq(t.schema.recordChanges.recordType, 'metric'), eq(t.schema.recordChanges.recordId, metricA)));
  // created, the reorder (the metric version moves), the rename.
  assert.deepEqual(rows.map((r) => r.kind), ['created', 'updated', 'updated']);
  assert.ok(rows.every((r) => r.departmentId === world.a.id));
  assert.deepEqual(rows.at(-1)?.delta, { title: ['Delivery', 'Delivery 2'] });

  const current = (await get(`/metrics/${metricA}`, tokens.managerA)).json() as { version: number; title: string };
  const noop = await patch(`/metrics/${metricA}`, tokens.managerA, { version: current.version, title: current.title });
  assert.equal(noop.statusCode, 200);
  assert.equal(noop.json().version, current.version, 'nothing changed, the version stays');
  const again = await t.db
    .select()
    .from(t.schema.recordChanges)
    .where(and(eq(t.schema.recordChanges.recordType, 'metric'), eq(t.schema.recordChanges.recordId, metricA)));
  assert.equal(again.length, rows.length);

  const criteria = await t.db
    .select()
    .from(t.schema.recordChanges)
    .where(and(eq(t.schema.recordChanges.recordType, 'criterion'), eq(t.schema.recordChanges.departmentId, world.a.id)));
  assert.ok(criteria.length >= 2);
});

test('INV-6: the same key and body returns the same metric; the same key with another body is 422 idempotency.mismatch', async () => {
  const key = randomUUID();
  const body = { title: 'Idempotent', description: '', jobTitleIds: [] };
  const first = await post('/metrics', tokens.managerA, body, key);
  const replay = await post('/metrics', tokens.managerA, body, key);
  assert.equal(first.statusCode, 201);
  assert.equal(replay.statusCode, 201);
  assert.equal(replay.json().id, first.json().id);
  const all = (await get('/metrics', tokens.managerA)).json() as { title: string }[];
  assert.equal(all.filter((m) => m.title === 'Idempotent').length, 1);
  const mismatch = await post('/metrics', tokens.managerA, { ...body, title: 'Other' }, key);
  assert.equal(mismatch.statusCode, 422);
  assert.equal(mismatch.json().code, 'idempotency.mismatch');

  // The same for a criterion.
  const ckey = randomUUID();
  const c1 = await post(`/metrics/${first.json().id}/criteria`, tokens.managerA, { kind: 'fixed', title: 'Once', weight: 10 }, ckey);
  const c2 = await post(`/metrics/${first.json().id}/criteria`, tokens.managerA, { kind: 'fixed', title: 'Once', weight: 10 }, ckey);
  assert.equal(c2.json().id, c1.json().id);
  assert.equal(((await get(`/metrics/${first.json().id}`, tokens.managerA)).json() as { criteria: unknown[] }).criteria.length, 1);
});

test('INV-1: a metric or criterion of another department is the same 404 as an unknown id, for reads and writes', async () => {
  const foreign = await get(`/metrics/${metricA}`, tokens.managerB);
  sameAnswer(foreign, await get(`/metrics/${randomUUID()}`, tokens.managerB));
  assert.equal(foreign.statusCode, 404);
  assert.equal(foreign.json().code, 'metric.not_found');

  const writes: [Res, Res][] = [
    [await patch(`/metrics/${metricA}`, tokens.managerB, { version: 1, title: 'x' }), await patch(`/metrics/${randomUUID()}`, tokens.managerB, { version: 1, title: 'x' })],
    [await del(`/metrics/${metricA}?version=1`, tokens.managerB), await del(`/metrics/${randomUUID()}?version=1`, tokens.managerB)],
    [await fixed(tokens.managerB, metricA, 'x', 10), await fixed(tokens.managerB, randomUUID(), 'x', 10)],
    [await post(`/metrics/${metricA}/criteria/reorder`, tokens.managerB, { ids: [], version: 1 }), await post(`/metrics/${randomUUID()}/criteria/reorder`, tokens.managerB, { ids: [], version: 1 })],
  ];
  for (const [a, b] of writes) {
    assert.equal(a.statusCode, 404);
    sameAnswer(a, b);
  }
  // Children are reached through the parent in one query: the criterion id alone is not enough.
  const byCriterion = [
    [await patch(`/criteria/${criterionA}`, tokens.managerB, { version: 1, title: 'x' }), await patch(`/criteria/${randomUUID()}`, tokens.managerB, { version: 1, title: 'x' })],
    [await del(`/criteria/${criterionA}?version=1`, tokens.managerB), await del(`/criteria/${randomUUID()}?version=1`, tokens.managerB)],
  ] as const;
  for (const [a, b] of byCriterion) {
    assert.equal(a.statusCode, 404);
    assert.equal(a.json().code, 'criterion.not_found');
    sameAnswer(a, b);
  }

  assert.deepEqual((await get('/metrics', tokens.managerB)).json(), [], 'the list stays inside the department');
  assert.equal((await get('/metrics/summary', tokens.managerB)).json().fixedCount, 0);
  // The criterion of A is untouched.
  assert.ok(((await get(`/metrics/${metricA}`, tokens.managerA)).json() as { criteria: { id: string }[] }).criteria.some((c) => c.id === criterionA));
});

test('an employee and an administrator outside a department cannot reach the board: 403 access.forbidden', async () => {
  for (const token of [tokens.employeeA, tokens.admin]) {
    for (const url of ['/metrics', '/metrics/summary', `/metrics/${metricA}`]) {
      const res = await get(url, token);
      assert.equal(res.statusCode, 403, url);
      assert.equal(res.json().code, 'access.forbidden');
    }
    assert.equal((await post('/metrics', token, { title: 'No' })).statusCode, 403);
  }
});

test('assigning to a job title; the title cannot be deleted while a metric holds it, and can after the metric is archived', async () => {
  const analyst = world.a.jobTitleIds['Аналитик'] ?? '';
  const metric = await createMetric(tokens.managerA, 'Analytics', [analyst]);
  assert.deepEqual(metric.jobTitleIds, [analyst]);

  const titles = (await get('/job-titles', tokens.managerA)).json() as { id: string; version: number }[];
  const title = titles.find((j) => j.id === analyst);
  assert.ok(title);
  const blocked = await del(`/job-titles/${analyst}?version=${title.version}`, tokens.managerA);
  assert.equal(blocked.statusCode, 409);
  assert.equal(blocked.json().code, 'job_title.in_use');

  const archived = await del(`/metrics/${metric.id}?version=${metric.version}`, tokens.managerA);
  assert.equal(archived.statusCode, 204, archived.body);
  assert.equal((await get(`/metrics/${metric.id}`, tokens.managerA)).statusCode, 404, 'an archived metric is gone for readers');
  assert.ok(!((await get('/metrics', tokens.managerA)).json() as { id: string }[]).some((m) => m.id === metric.id));

  const freed = await del(`/job-titles/${analyst}?version=${title.version}`, tokens.managerA);
  assert.equal(freed.statusCode, 204, freed.body);
  // The row is kept (soft delete): published answers point at its criteria.
  const { eq } = await import('drizzle-orm');
  const [row] = await t.db.select().from(t.schema.metrics).where(eq(t.schema.metrics.id, metric.id));
  assert.ok(row?.archivedAt);
});

test('deleting a criterion archives it: it leaves the board and the summary', async () => {
  const metric = await createMetric(tokens.managerA, 'Short-lived');
  const c = (await fixed(tokens.managerA, metric.id, 'Temp', 25)).json() as { id: string; version: number };
  const before = (await get('/metrics/summary', tokens.managerA)).json();
  const res = await del(`/criteria/${c.id}?version=${c.version}`, tokens.managerA);
  assert.equal(res.statusCode, 204, res.body);
  assert.equal(((await get(`/metrics/${metric.id}`, tokens.managerA)).json() as { criteria: unknown[] }).criteria.length, 0);
  assert.equal((await get('/metrics/summary', tokens.managerA)).json().fixedWeightTotal, before.fixedWeightTotal - 25);
  const { eq } = await import('drizzle-orm');
  const [row] = await t.db.select().from(t.schema.criteria).where(eq(t.schema.criteria.id, c.id));
  assert.ok(row?.archivedAt, 'kept as a row');
  assert.equal((await del(`/criteria/${c.id}?version=${c.version}`, tokens.managerA)).statusCode, 404);
});

// --- INV-8: the listener of `reviews` does not exist yet (phase 6) -----------
// The module is wired straight to the real repositories with a recording
// listener, and the use-cases are called directly — the same code the routes run.

interface Calls {
  previews: MetricResetScope[];
  applies: MetricResetScope[];
}

async function resetModule(options: { impact: ResetImpact; failApply?: boolean }) {
  const { withUnitOfWork } = await import('../../src/platform/unit-of-work/index.js');
  const { buildMetricsModule, DrizzleCriterionRepository, DrizzleMetricRepository } = await import('../../src/modules/metrics/metrics-module.js');
  const { DrizzleJobTitleRepository, DrizzleProjectRepository, DrizzleWeightScaleRepository } = await import(
    '../../src/modules/directories/directories-module.js'
  );
  const { buildActivityModule } = await import('../../src/modules/activity/activity-module.js');
  const { buildPeriodsModule, DrizzlePeriodRepository } = await import('../../src/modules/periods/periods-module.js');

  const calls: Calls = { previews: [], applies: [] };
  const listener: MetricChangeListener = {
    previewResetInTx: async (_tx, scope) => {
      calls.previews.push(scope);
      return options.impact;
    },
    applyResetInTx: async (_tx, scope) => {
      calls.applies.push(scope);
      if (options.failApply) throw new Error('the reset failed halfway');
      return options.impact;
    },
  };
  const activity = buildActivityModule();
  const periods = buildPeriodsModule({
    plan: { catalog: async () => [], publishedMetrics: async () => null, resetListener: () => { throw new Error('unused'); } },
    periods: new DrizzlePeriodRepository(),
    employees: { listActiveEmployeesInTx: async () => [] },
    listeners: [],
    checker: { can: async () => true },
    recorder: activity.recorder,
    idempotency: { withTx: () => { throw new Error('unused'); }, claim: async () => ({ kind: 'fresh' }), complete: async () => {} },
    runInTx: withUnitOfWork,
    clock: { now: () => new Date() },
    ids: { uuid: () => randomUUID() },
  });
  const { DrizzleIdempotencyStore } = await import('../../src/platform/idempotency/index.js');
  const module = buildMetricsModule({
    metrics: new DrizzleMetricRepository(),
    criteria: new DrizzleCriterionRepository(),
    jobTitles: new DrizzleJobTitleRepository(),
    projects: new DrizzleProjectRepository(),
    weightScales: new DrizzleWeightScaleRepository(),
    periodGate: periods.gate,
    viewerJobTitles: { find: async () => null },
    listeners: [listener],
    checker: { can: async () => true },
    recorder: activity.recorder,
    idempotency: new DrizzleIdempotencyStore({ now: () => new Date() }),
    runInTx: withUnitOfWork,
    clock: { now: () => new Date() },
    ids: { uuid: () => randomUUID() },
  });
  return { module, calls };
}

async function viewerOfA(): Promise<Viewer> {
  const { eq } = await import('drizzle-orm');
  const [row] = await t.db.select().from(t.schema.users).where(eq(t.schema.users.email, world.a.manager));
  assert.ok(row);
  return { id: row.id as UserId, departmentId: world.a.id as DepartmentId, isAdmin: false };
}

const IMPACT: ResetImpact = { employees: 2, reviews: 2, items: 5 };

test('INV-8: a change that resets answers is 409 metric.reset_confirmation_required with meta.affected, and NOTHING is written', async () => {
  const { module, calls } = await resetModule({ impact: IMPACT });
  const viewer = await viewerOfA();
  const metric = await createMetric(tokens.managerA, 'Reset me');
  const developer = world.a.jobTitleIds['Разработчик'] ?? '';

  const res = await module.updateMetric(viewer, metric.id as MetricId, { jobTitleIds: [developer], version: metric.version, confirmReset: false });
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'metric.reset_confirmation_required');
  assert.deepEqual(res.error.context, { metricId: metric.id, affected: IMPACT });
  assert.equal(calls.applies.length, 0);

  const after = (await get(`/metrics/${metric.id}`, tokens.managerA)).json() as { version: number; jobTitleIds: string[] };
  assert.equal(after.version, metric.version);
  assert.deepEqual(after.jobTitleIds, [], 'the assignment did not change');

  // A title or description never resets anything: no preview, no confirmation.
  const calm = await module.updateMetric(viewer, metric.id as MetricId, { title: 'Reset me, renamed', version: metric.version, confirmReset: false });
  assert.ok(calm.ok);
  assert.equal(calls.previews.length, 1, 'only the assignment change asked the listener');
});

test('INV-8: with confirmReset the change and the reset happen together, once, with a "reset" row in the history', async () => {
  const { module, calls } = await resetModule({ impact: IMPACT });
  const viewer = await viewerOfA();
  const metric = await createMetric(tokens.managerA, 'Confirm me');
  const developer = world.a.jobTitleIds['Разработчик'] ?? '';

  const res = await module.updateMetric(viewer, metric.id as MetricId, { jobTitleIds: [developer], version: metric.version, confirmReset: true });
  assert.ok(res.ok, res.ok ? '' : res.error.message);
  assert.deepEqual(res.value.jobTitleIds, [developer]);
  assert.equal(calls.applies.length, 1);
  assert.deepEqual(calls.applies[0], {
    departmentId: world.a.id,
    metricId: metric.id,
    criterionIds: null,
    // Whole team → one title: everyone except that title loses the metric.
    employees: { kind: 'except', jobTitleIds: [developer] },
  });

  const { and, eq } = await import('drizzle-orm');
  const rows = await t.db
    .select()
    .from(t.schema.recordChanges)
    .where(and(eq(t.schema.recordChanges.recordType, 'metric'), eq(t.schema.recordChanges.recordId, metric.id)));
  const reset = rows.find((r) => r.origin === 'reset');
  assert.ok(reset, 'the reset is in the history');
  assert.deepEqual(reset.delta, { answers: [null, IMPACT] });
});

test('INV-8: if the reset fails halfway, the change is rolled back with it (one transaction)', async () => {
  const { module } = await resetModule({ impact: IMPACT, failApply: true });
  const viewer = await viewerOfA();
  const metric = await createMetric(tokens.managerA, 'Atomic');
  const developer = world.a.jobTitleIds['Разработчик'] ?? '';

  await assert.rejects(
    () => module.updateMetric(viewer, metric.id as MetricId, { jobTitleIds: [developer], version: metric.version, confirmReset: true }),
    /the reset failed halfway/,
  );

  const after = (await get(`/metrics/${metric.id}`, tokens.managerA)).json() as { version: number; jobTitleIds: string[] };
  assert.equal(after.version, metric.version, 'the version did not move');
  assert.deepEqual(after.jobTitleIds, [], 'the assignment is unchanged');
  const { and, eq } = await import('drizzle-orm');
  const rows = await t.db
    .select()
    .from(t.schema.recordChanges)
    .where(and(eq(t.schema.recordChanges.recordType, 'metric'), eq(t.schema.recordChanges.recordId, metric.id)));
  assert.deepEqual(rows.map((r) => r.kind), ['created'], 'no audit row of the failed change either');
});

test('INV-8: deleting a metric and adding a criterion to an assigned metric also ask for confirmation', async () => {
  const { module } = await resetModule({ impact: IMPACT });
  const viewer = await viewerOfA();
  const metric = await createMetric(tokens.managerA, 'Delete or extend');

  const newCriterion = await module.createCriterion(
    viewer,
    metric.id as MetricId,
    { kind: 'fixed', title: 'Extra', description: '', weight: 10, projectId: null, confirmReset: false },
    { key: randomUUID(), requestHash: 'h1' },
  );
  assert.ok(!newCriterion.ok);
  assert.equal(newCriterion.error.code, 'metric.reset_confirmation_required');
  assert.equal(((await get(`/metrics/${metric.id}`, tokens.managerA)).json() as { criteria: unknown[] }).criteria.length, 0);

  const removal = await module.deleteMetric(viewer, metric.id as MetricId, { version: metric.version, confirmReset: false });
  assert.ok(!removal.ok);
  assert.equal(removal.error.code, 'metric.reset_confirmation_required');
  assert.equal((await get(`/metrics/${metric.id}`, tokens.managerA)).statusCode, 200, 'still there');

  const confirmed = await module.deleteMetric(viewer, metric.id as MetricId, { version: metric.version, confirmReset: true });
  assert.ok(confirmed.ok);
  assert.equal((await get(`/metrics/${metric.id}`, tokens.managerA)).statusCode, 404);
});

test('INV-2: once the latest quarter is published every write is 409 period.locked, reads still work; a new quarter opens it', async () => {
  const created = await post('/periods', tokens.managerA, { year: 2026, quarter: 1 });
  assert.equal(created.statusCode, 201, created.body);
  const metric = await createMetric(tokens.managerA, 'Before publication');
  const c = (await fixed(tokens.managerA, metric.id, 'Kept', 10)).json() as { id: string; version: number };

  const { and, eq } = await import('drizzle-orm');
  await t.db
    .update(t.schema.periods)
    .set({ status: 'published', publishedAt: new Date() })
    .where(and(eq(t.schema.periods.departmentId, world.a.id), eq(t.schema.periods.status, 'active')));

  const writes: Res[] = [
    await post('/metrics', tokens.managerA, { title: 'Late' }),
    await patch(`/metrics/${metric.id}`, tokens.managerA, { version: metric.version, title: 'Late' }),
    await del(`/metrics/${metric.id}?version=${metric.version}`, tokens.managerA),
    await fixed(tokens.managerA, metric.id, 'Late', 10),
    await patch(`/criteria/${c.id}`, tokens.managerA, { version: c.version, title: 'Late' }),
    await del(`/criteria/${c.id}?version=${c.version}`, tokens.managerA),
    await post(`/metrics/${metric.id}/criteria/reorder`, tokens.managerA, { ids: [c.id], version: metric.version }),
  ];
  for (const res of writes) {
    assert.equal(res.statusCode, 409, res.body);
    assert.equal(res.json().code, 'period.locked');
  }
  assert.equal((await get(`/metrics/${metric.id}`, tokens.managerA)).statusCode, 200);
  assert.equal((await get('/metrics', tokens.managerA)).statusCode, 200);

  // Department B has no quarter at all: its board is writable.
  assert.equal((await post('/metrics', tokens.managerB, { title: 'B works' })).statusCode, 201);

  assert.equal((await post('/periods', tokens.managerA, { year: 2026, quarter: 2 })).statusCode, 201);
  assert.equal((await post('/metrics', tokens.managerA, { title: 'Open again' })).statusCode, 201);
});
