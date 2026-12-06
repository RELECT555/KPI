import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  allow,
  counterIds,
  DEPARTMENT_A,
  denyAll,
  fixedClock,
  idem,
  memoryIdempotency,
  passthroughTx,
  recordingRecorder,
  viewerIn,
} from '../../../platform/extensions/testing/index.js';
import { ConflictError } from '../../../shared/errors/index.js';
import { brand, type CriterionId, type MetricId, type ProjectId } from '../../../shared/ids/index.js';
import { err, ok } from '../../../shared/result/index.js';
import { makeCreateCriterion, type CreateCriterionDeps } from './create-criterion.js';
import { makeDeleteCriterion, type DeleteCriterionDeps } from './delete-criterion.js';
import { METRIC_MANAGE } from './extensions/actions.js';
import { makeGetMetricsSummary } from './get-metrics-summary.js';
import {
  fakeCriterionRepository,
  fakeListener,
  fakeMetricRepository,
  fixedCriterion,
  jobTitleId,
  manualCriterion,
  metric,
} from './repository-fake.js';
import { makeReorderCriteria, type ReorderCriteriaDeps } from './reorder-criteria.js';
import { makeUpdateCriterion, type UpdateCriterionDeps } from './update-criterion.js';

const manager = viewerIn(DEPARTMENT_A);
const metricId = brand<MetricId>('00000000-0000-4000-8000-0000000000b1');
const c1 = brand<CriterionId>('00000000-0000-4000-8000-0000000000c1');
const c2 = brand<CriterionId>('00000000-0000-4000-8000-0000000000c2');
const c3 = brand<CriterionId>('00000000-0000-4000-8000-0000000000c3');
const project = brand<ProjectId>('00000000-0000-4000-8000-0000000000d1');
const dev = jobTitleId(1);
const open = { assertWritableInTx: async () => ok(undefined) };
const locked = { assertWritableInTx: async () => err(new ConflictError('Period is published', {}, 'period.locked')) };
const affected = { employees: 3, reviews: 3, items: 7 };
const scale = { find: async () => ({ s: 10, m: 15, l: 20 }) };
const projects = { exists: async (_d: typeof DEPARTMENT_A, id: ProjectId) => id === project, namesOf: async () => [] };

const parent = () =>
  metric(metricId, DEPARTMENT_A, {
    jobTitleIds: [dev],
    version: 5,
    criteria: [fixedCriterion(c1, metricId, 40, { position: 1, version: 2 }), manualCriterion(c2, metricId, { position: 2, version: 3 })],
  });

function createDeps(overrides: Partial<CreateCriterionDeps> = {}) {
  const trace: string[] = [];
  const recorder = recordingRecorder();
  const deps: CreateCriterionDeps = {
    metrics: fakeMetricRepository({ lockInDepartment: async (d, id) => (d === DEPARTMENT_A && id === metricId ? parent() : null) }),
    criteria: fakeCriterionRepository({
      insert: async (input) => (trace.push('insert'), { ...input.fields, id: input.id, metricId: input.metricId, position: 3, version: 1 }),
      findInDepartment: async () => fixedCriterion(c1, metricId),
    }),
    projects,
    weightScales: scale,
    listeners: [],
    periodGate: open,
    checker: allow(METRIC_MANAGE),
    recorder,
    idempotency: memoryIdempotency(),
    runInTx: passthroughTx,
    clock: fixedClock(),
    ids: counterIds(),
    ...overrides,
  };
  return { run: makeCreateCriterion(deps), trace, recorder };
}

test('create fixed: stored with the weight and the optional project; audited', async () => {
  const { run, recorder } = createDeps();
  const res = await run(manager, metricId, { kind: 'fixed', title: 'Speed', description: '', weight: 30, projectId: project, confirmReset: false }, idem());
  assert.ok(res.ok);
  assert.equal(res.value.kind, 'fixed');
  assert.equal(res.value.kind === 'fixed' && res.value.weight, 30);
  assert.equal(recorder.changes[0]?.recordType, 'criterion');
  assert.equal(recorder.changes[0]?.kind, 'created');
});

test('create manual: the department scale is copied now, so a later change of the scale does not touch it', async () => {
  const { run } = createDeps({ weightScales: { find: async () => ({ s: 5, m: 8, l: 13 }) } });
  const res = await run(manager, metricId, { kind: 'manual', title: 'Work', description: '', source: 'projects', confirmReset: false }, idem());
  assert.ok(res.ok);
  assert.deepEqual(res.value.kind === 'manual' && res.value.weights, { s: 5, m: 8, l: 13 });
  assert.equal(res.value.kind === 'manual' && res.value.source, 'projects');
});

test('create: a project of another department is criterion.project_not_found; a weight out of 1–100 is validation.invalid', async () => {
  const { run, trace } = createDeps();
  const foreign = await run(manager, metricId, { kind: 'fixed', title: 'x', description: '', weight: 10, projectId: brand<ProjectId>('00000000-0000-4000-8000-0000000000ee'), confirmReset: false }, idem());
  assert.ok(!foreign.ok);
  assert.equal(foreign.error.code, 'criterion.project_not_found');
  const heavy = await run(manager, metricId, { kind: 'fixed', title: 'x', description: '', weight: 101, projectId: null, confirmReset: false }, idem('key-0000-0002'));
  assert.ok(!heavy.ok);
  assert.equal(heavy.error.code, 'validation.invalid');
  assert.deepEqual(trace, []);
});

test('INV-8: adding a criterion where answers exist needs confirmReset; with it, the reset covers the whole metric', async () => {
  const listener = fakeListener(affected);
  const { run, trace } = createDeps({ listeners: [listener] });
  const input = { kind: 'fixed', title: 'x', description: '', weight: 10, projectId: null } as const;
  const refused = await run(manager, metricId, { ...input, confirmReset: false }, idem('key-0000-0003'));
  assert.ok(!refused.ok);
  assert.equal(refused.error.code, 'metric.reset_confirmation_required');
  assert.deepEqual(trace, []);

  const confirmed = await run(manager, metricId, { ...input, confirmReset: true }, idem('key-0000-0004'));
  assert.ok(confirmed.ok);
  assert.deepEqual(trace, ['insert']);
  assert.equal(listener.applied[0]?.criterionIds, null);
  assert.deepEqual(listener.applied[0]?.employees, { kind: 'only', jobTitleIds: [dev] });
});

test('create: unknown or foreign metric is metric.not_found; locked quarter is period.locked; no right is access.forbidden', async () => {
  const input = { kind: 'fixed', title: 'x', description: '', weight: 10, projectId: null, confirmReset: false } as const;
  const unknown = await createDeps().run(manager, brand<MetricId>('00000000-0000-4000-8000-0000000000b9'), input, idem());
  assert.ok(!unknown.ok);
  assert.equal(unknown.error.code, 'metric.not_found');
  const lockedRes = await createDeps({ periodGate: locked }).run(manager, metricId, input, idem());
  assert.ok(!lockedRes.ok);
  assert.equal(lockedRes.error.code, 'period.locked');
  const denied = await createDeps({ checker: denyAll }).run(manager, metricId, input, idem());
  assert.ok(!denied.ok);
  assert.equal(denied.error.code, 'access.forbidden');
});

function updateDeps(overrides: Partial<UpdateCriterionDeps> = {}) {
  const trace: string[] = [];
  const recorder = recordingRecorder();
  const deps: UpdateCriterionDeps = {
    metrics: fakeMetricRepository({ lockInDepartment: async () => parent() }),
    criteria: fakeCriterionRepository({
      findInDepartment: async (d, id) => (d === DEPARTMENT_A ? (parent().criteria.find((c) => c.id === id) ?? null) : null),
      update: async (id, fields, version) => (
        trace.push('update'),
        { kind: 'written', criterion: { ...fields, id, metricId, position: 1, version: version + 1 } }
      ),
    }),
    projects,
    weightScales: scale,
    listeners: [],
    periodGate: open,
    checker: allow(METRIC_MANAGE),
    recorder,
    runInTx: passthroughTx,
    clock: fixedClock(),
    ...overrides,
  };
  return { run: makeUpdateCriterion(deps), trace, recorder };
}

test('update: a weight or a title resets nothing; the audit row carries the changed fields only', async () => {
  const listener = fakeListener(affected);
  const { run, recorder } = updateDeps({ listeners: [listener] });
  const res = await run(manager, c1, { weight: 55, title: 'Pace', version: 2, confirmReset: false });
  assert.ok(res.ok);
  assert.equal(res.value.version, 3);
  assert.equal(listener.previews.length, 0);
  assert.deepEqual(recorder.changes[0]?.delta, { title: ['Criterion c1', 'Pace'], weight: [40, 55] });
});

test('INV-8: a change of kind needs confirmReset (409 with the affected list); confirmed, it resets the answers of that criterion only', async () => {
  const listener = fakeListener(affected);
  const { run, trace } = updateDeps({ listeners: [listener] });
  const refused = await run(manager, c1, { kind: 'manual', source: 'free', version: 2, confirmReset: false });
  assert.ok(!refused.ok);
  assert.equal(refused.error.code, 'metric.reset_confirmation_required');
  assert.deepEqual(refused.error.context, { metricId, affected });
  assert.deepEqual(trace, []);

  const confirmed = await run(manager, c1, { kind: 'manual', source: 'free', version: 2, confirmReset: true });
  assert.ok(confirmed.ok);
  assert.equal(confirmed.value.kind, 'manual');
  assert.deepEqual(listener.applied[0]?.criterionIds, [c1]);
});

test('update: the same values is no change; a stale version is criterion.version_conflict; a project of another department is refused', async () => {
  const { run, trace } = updateDeps();
  const same = await run(manager, c1, { weight: 40, version: 2, confirmReset: false });
  assert.ok(same.ok);
  assert.deepEqual(trace, []);

  const stale = await run(manager, c1, { weight: 41, version: 1, confirmReset: false });
  assert.ok(!stale.ok);
  assert.equal(stale.error.code, 'criterion.version_conflict');
  assert.deepEqual(stale.error.context, { currentVersion: 2 });

  const foreign = await run(manager, c1, { projectId: brand<ProjectId>('00000000-0000-4000-8000-0000000000ee'), version: 2, confirmReset: false });
  assert.ok(!foreign.ok);
  assert.equal(foreign.error.code, 'criterion.project_not_found');
});

test('update: INV-1 a criterion of another department is criterion.not_found; locked is period.locked', async () => {
  const foreign = await updateDeps().run(viewerIn('00000000-0000-4000-8000-00000000000b' as never), c1, { weight: 41, version: 2, confirmReset: false });
  assert.ok(!foreign.ok);
  assert.equal(foreign.error.code, 'criterion.not_found');
  const lockedRes = await updateDeps({ periodGate: locked }).run(manager, c1, { weight: 41, version: 2, confirmReset: false });
  assert.ok(!lockedRes.ok);
  assert.equal(lockedRes.error.code, 'period.locked');
});

function deleteDeps(overrides: Partial<DeleteCriterionDeps> = {}) {
  const trace: string[] = [];
  const recorder = recordingRecorder();
  const deps: DeleteCriterionDeps = {
    metrics: fakeMetricRepository({ lockInDepartment: async () => parent() }),
    criteria: fakeCriterionRepository({
      findInDepartment: async (_d, id) => parent().criteria.find((c) => c.id === id) ?? null,
      archive: async () => (trace.push('archive'), { kind: 'archived' }),
    }),
    listeners: [],
    periodGate: open,
    checker: allow(METRIC_MANAGE),
    recorder,
    runInTx: passthroughTx,
    clock: fixedClock(),
    ...overrides,
  };
  return { run: makeDeleteCriterion(deps), trace, recorder };
}

test('delete criterion: archived after the confirmed reset of its answers; without confirmation nothing happens', async () => {
  const listener = fakeListener(affected);
  const { run, trace, recorder } = deleteDeps({ listeners: [listener] });
  const refused = await run(manager, c1, { version: 2, confirmReset: false });
  assert.ok(!refused.ok);
  assert.equal(refused.error.code, 'metric.reset_confirmation_required');
  assert.deepEqual(trace, []);

  const done = await run(manager, c1, { version: 2, confirmReset: true });
  assert.ok(done.ok);
  assert.deepEqual(trace, ['archive']);
  assert.deepEqual(listener.applied[0]?.criterionIds, [c1]);
  assert.deepEqual(recorder.changes.map((c) => c.kind), ['updated', 'deleted']);
});

test('delete criterion: stale version and foreign criterion', async () => {
  const stale = await deleteDeps().run(manager, c1, { version: 1, confirmReset: false });
  assert.ok(!stale.ok);
  assert.equal(stale.error.code, 'criterion.version_conflict');
  const foreign = await deleteDeps({ criteria: fakeCriterionRepository({ findInDepartment: async () => null }) }).run(manager, c1, { version: 2, confirmReset: false });
  assert.ok(!foreign.ok);
  assert.equal(foreign.error.code, 'criterion.not_found');
});

function reorderDeps(overrides: Partial<ReorderCriteriaDeps> = {}) {
  const trace: string[] = [];
  const recorder = recordingRecorder();
  let order: readonly CriterionId[] = [];
  const deps: ReorderCriteriaDeps = {
    metrics: fakeMetricRepository({
      lockInDepartment: async () => parent(),
      update: async (_id, _patch, version) => (trace.push('bump'), { kind: 'written', metric: metric(metricId, DEPARTMENT_A, { version: version + 1 }) }),
      findInDepartment: async () => {
        const p = parent();
        return { ...p, version: 6, criteria: order.map((id) => p.criteria.find((c) => c.id === id)).flatMap((c) => (c ? [c] : [])) };
      },
    }),
    criteria: fakeCriterionRepository({
      setPositions: async (_m, ids) => {
        trace.push('positions');
        order = ids;
      },
    }),
    periodGate: open,
    checker: allow(METRIC_MANAGE),
    recorder,
    runInTx: passthroughTx,
    clock: fixedClock(),
    ...overrides,
  };
  return { run: makeReorderCriteria(deps), trace, recorder };
}

test('reorder: the new order is stored, the metric version moves on, nothing is reset', async () => {
  const { run, trace, recorder } = reorderDeps();
  const res = await run(manager, metricId, { ids: [c2, c1], version: 5 });
  assert.ok(res.ok);
  assert.deepEqual(res.value.criteria.map((c) => c.id), [c2, c1]);
  assert.deepEqual(trace, ['bump', 'positions']);
  assert.deepEqual(recorder.changes[0]?.delta, { criteriaOrder: [[c1, c2], [c2, c1]] });
});

test('reorder: ids must be exactly the criteria of the metric, each once', async () => {
  const { run, trace } = reorderDeps();
  for (const ids of [[c1], [c1, c2, c3], [c1, c1], [c1, c3]]) {
    const res = await run(manager, metricId, { ids, version: 5 });
    assert.ok(!res.ok, JSON.stringify(ids));
    assert.equal(res.error.code, 'validation.invalid');
  }
  assert.deepEqual(trace, []);
});

test('reorder: the same order is no change; a stale metric version conflicts; locked and foreign are refused', async () => {
  const { run, trace } = reorderDeps();
  assert.ok((await run(manager, metricId, { ids: [c1, c2], version: 5 })).ok);
  assert.deepEqual(trace, []);
  const stale = await run(manager, metricId, { ids: [c2, c1], version: 4 });
  assert.ok(!stale.ok);
  assert.equal(stale.error.code, 'metric.version_conflict');
  const lockedRes = await reorderDeps({ periodGate: locked }).run(manager, metricId, { ids: [c2, c1], version: 5 });
  assert.ok(!lockedRes.ok);
  assert.equal(lockedRes.error.code, 'period.locked');
  const foreign = await reorderDeps({ metrics: fakeMetricRepository({ lockInDepartment: async () => null }) }).run(manager, metricId, { ids: [c2, c1], version: 5 });
  assert.ok(!foreign.ok);
  assert.equal(foreign.error.code, 'metric.not_found');
});

test('summary: sums the fixed weights of the whole department; needs metric.manage', async () => {
  const metrics = fakeMetricRepository({
    listInDepartment: async (d) => [
      metric('m1', d, { criteria: [fixedCriterion(c1, 'm1', 60), fixedCriterion(c2, 'm1', 30)] }),
      metric('m2', d, { criteria: [fixedCriterion(c3, 'm2', 15)] }),
    ],
  });
  const summary = makeGetMetricsSummary({ metrics, checker: allow(METRIC_MANAGE) });
  const res = await summary(manager);
  assert.ok(res.ok);
  assert.deepEqual([res.value.status, res.value.fixedWeightTotal, res.value.excess], ['exceeded', 105, 5]);
  const denied = await makeGetMetricsSummary({ metrics, checker: denyAll })(manager);
  assert.ok(!denied.ok);
  assert.equal(denied.error.code, 'access.forbidden');
});
