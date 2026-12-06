import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ConflictError } from '../../../shared/errors/index.js';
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
import { brand, type MetricId } from '../../../shared/ids/index.js';
import { err, ok } from '../../../shared/result/index.js';
import { makeCreateMetric, type CreateMetricDeps } from './create-metric.js';
import { makeDeleteMetric, type DeleteMetricDeps } from './delete-metric.js';
import { METRIC_MANAGE } from './extensions/actions.js';
import { fakeListener, fakeMetricRepository, jobTitleId, metric } from './repository-fake.js';
import { makeUpdateMetric, type UpdateMetricDeps } from './update-metric.js';

const manager = viewerIn(DEPARTMENT_A);
const id = brand<MetricId>('00000000-0000-4000-8000-0000000000b1');
const [dev, analyst] = [jobTitleId(1), jobTitleId(2)];
const open = { assertWritableInTx: async () => ok(undefined) };
const locked = { assertWritableInTx: async () => err(new ConflictError('Period is published', {}, 'period.locked')) };
const knownTitles = { find: async (departmentId: typeof DEPARTMENT_A, titleId: string) => (titleId.endsWith('f1') || titleId.endsWith('f2') ? { id: jobTitleId(1), departmentId, name: 'x' } : null) };
const affected = { employees: 2, reviews: 2, items: 5 };

function create(overrides: Partial<CreateMetricDeps> = {}) {
  const trace: string[] = [];
  const recorder = recordingRecorder();
  const deps: CreateMetricDeps = {
    metrics: fakeMetricRepository({
      insert: async (input) => (trace.push('insert'), metric(input.id, input.departmentId, { title: input.title, description: input.description, jobTitleIds: input.jobTitleIds })),
      findInDepartment: async (d, mid) => metric(mid, d),
    }),
    jobTitles: knownTitles as never,
    periodGate: open,
    checker: allow(METRIC_MANAGE),
    recorder,
    idempotency: memoryIdempotency(),
    runInTx: passthroughTx,
    clock: fixedClock(),
    ids: counterIds(),
    ...overrides,
  };
  return { run: makeCreateMetric(deps), trace, recorder };
}

test('create: trims, stores, records; no job titles means the whole team', async () => {
  const { run, recorder } = create();
  const res = await run(manager, { title: '  Quality ', description: ' d ', jobTitleIds: [] }, idem());
  assert.ok(res.ok);
  assert.equal(res.value.title, 'Quality');
  assert.deepEqual(res.value.jobTitleIds, []);
  assert.equal(recorder.changes[0]?.recordType, 'metric');
  assert.equal(recorder.changes[0]?.kind, 'created');
  assert.equal(recorder.changes[0]?.departmentId, DEPARTMENT_A);
});

test('create: repeated job titles are one; a title from another department is metric.job_title_unknown, nothing written', async () => {
  const { run, trace } = create();
  const twice = await run(manager, { title: 'Q', description: '', jobTitleIds: [dev, dev, analyst] }, idem());
  assert.ok(twice.ok);
  assert.deepEqual(twice.value.jobTitleIds, [dev, analyst]);

  trace.length = 0;
  const foreign = await run(manager, { title: 'Q', description: '', jobTitleIds: ['00000000-0000-4000-8000-0000000000ff'] }, idem('key-0000-0002'));
  assert.ok(!foreign.ok);
  assert.equal(foreign.error.code, 'metric.job_title_unknown');
  assert.deepEqual(trace, []);
});

test('create: a title is required and at most 100 characters, a description at most 1000', async () => {
  const { run } = create();
  for (const [title, description] of [['  ', ''], ['x'.repeat(101), ''], ['ok', 'y'.repeat(1001)]] as const) {
    const res = await run(manager, { title, description, jobTitleIds: [] }, idem());
    assert.ok(!res.ok);
    assert.equal(res.error.code, 'validation.invalid');
  }
});

test('INV-2: a published quarter refuses a new metric with period.locked', async () => {
  const { run, trace } = create({ periodGate: locked });
  const res = await run(manager, { title: 'Q', description: '', jobTitleIds: [] }, idem());
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'period.locked');
  assert.deepEqual(trace, []);
});

test('create: without metric.manage it is access.forbidden; INV-6 the same key replays', async () => {
  const denied = await create({ checker: denyAll }).run(manager, { title: 'Q', description: '', jobTitleIds: [] }, idem());
  assert.ok(!denied.ok);
  assert.equal(denied.error.code, 'access.forbidden');

  const { run, trace } = create();
  const first = await run(manager, { title: 'Q', description: '', jobTitleIds: [] }, idem('key-0000-0003', 'h'));
  const second = await run(manager, { title: 'Q', description: '', jobTitleIds: [] }, idem('key-0000-0003', 'h'));
  assert.ok(first.ok && second.ok);
  assert.equal(trace.filter((t) => t === 'insert').length, 1);
  const other = await run(manager, { title: 'Z', description: '', jobTitleIds: [] }, idem('key-0000-0003', 'other'));
  assert.ok(!other.ok);
  assert.equal(other.error.code, 'idempotency.mismatch');
});

function update(overrides: Partial<UpdateMetricDeps> = {}, before = metric(id, DEPARTMENT_A, { jobTitleIds: [dev], version: 3 })) {
  const trace: string[] = [];
  const recorder = recordingRecorder();
  const deps: UpdateMetricDeps = {
    metrics: fakeMetricRepository({
      lockInDepartment: async (d, mid) => (d === DEPARTMENT_A && mid === id ? before : null),
      update: async (_id, patch, version) => (
        trace.push('update'),
        { kind: 'written', metric: metric(id, DEPARTMENT_A, { ...before, ...patch, version: version + 1 }) }
      ),
    }),
    jobTitles: knownTitles as never,
    listeners: [],
    periodGate: open,
    checker: allow(METRIC_MANAGE),
    recorder,
    runInTx: passthroughTx,
    clock: fixedClock(),
    ...overrides,
  };
  return { run: makeUpdateMetric(deps), trace, recorder };
}

test('update: a rename or a new description resets nothing — the listeners are not even asked', async () => {
  const listener = fakeListener(affected);
  const { run, recorder } = update({ listeners: [listener] });
  const res = await run(manager, id, { title: 'Quality of work', description: 'new', version: 3, confirmReset: false });
  assert.ok(res.ok);
  assert.equal(res.value.title, 'Quality of work');
  assert.equal(listener.previews.length, 0);
  assert.equal(listener.applied.length, 0);
  assert.deepEqual(Object.keys(recorder.changes[0]?.delta ?? {}).sort(), ['description', 'title']);
});

test('INV-8: a change of the assignment that touches answers needs confirmReset: 409 with the affected list, nothing written', async () => {
  const listener = fakeListener(affected);
  const { run, trace, recorder } = update({ listeners: [listener] });
  const res = await run(manager, id, { jobTitleIds: [analyst], version: 3, confirmReset: false });
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'metric.reset_confirmation_required');
  assert.deepEqual(res.error.context, { metricId: id, affected });
  assert.deepEqual(trace, []);
  assert.equal(listener.applied.length, 0);
  assert.equal(recorder.changes.length, 0);
});

test('INV-8: with confirmReset the change and the reset happen in one transaction, the reset is audited as such', async () => {
  const listener = fakeListener(affected);
  const { run, trace, recorder } = update({ listeners: [listener] });
  const res = await run(manager, id, { jobTitleIds: [analyst], version: 3, confirmReset: true });
  assert.ok(res.ok);
  assert.deepEqual(res.value.jobTitleIds, [analyst]);
  assert.deepEqual(trace, ['update']);
  assert.equal(listener.applied.length, 1);
  assert.deepEqual(listener.applied[0]?.employees, { kind: 'only', jobTitleIds: [dev, analyst] });
  assert.equal(listener.applied[0]?.criterionIds, null);
  assert.deepEqual(recorder.changes.map((c) => [c.origin, c.kind]), [['reset', 'updated'], ['user', 'updated']]);
  assert.deepEqual(recorder.changes[0]?.delta, { answers: [null, affected] });
});

test('INV-8: an assignment change that touches no answers needs no confirmation', async () => {
  const none = fakeListener({ employees: 0, reviews: 0, items: 0 });
  const { run } = update({ listeners: [none] });
  const res = await run(manager, id, { jobTitleIds: [analyst], version: 3, confirmReset: false });
  assert.ok(res.ok);
  assert.equal(none.applied.length, 0);
});

test('INV-8: a failure while resetting propagates — the transaction is the unit, nothing is turned into a Result', async () => {
  const broken = {
    previewResetInTx: async () => affected,
    applyResetInTx: async () => {
      throw new Error('reviews are down');
    },
  };
  const { run, recorder } = update({ listeners: [broken] });
  await assert.rejects(() => run(manager, id, { jobTitleIds: [analyst], version: 3, confirmReset: true }), /reviews are down/);
  assert.equal(recorder.changes.length, 0);
});

test('update: the same assignment or the same words is no change — nothing is written, nothing reset', async () => {
  const listener = fakeListener(affected);
  const { run, trace, recorder } = update({ listeners: [listener] });
  const res = await run(manager, id, { title: 'Quality', jobTitleIds: [dev], version: 3, confirmReset: false });
  assert.ok(res.ok);
  assert.equal(res.value.version, 3);
  assert.deepEqual(trace, []);
  assert.equal(recorder.changes.length, 0);
  assert.equal(listener.previews.length, 0);
});

test('INV-5: a stale version is metric.version_conflict with currentVersion, nothing written', async () => {
  const { run, trace } = update();
  const res = await run(manager, id, { title: 'New', version: 2, confirmReset: false });
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'metric.version_conflict');
  assert.deepEqual(res.error.context, { currentVersion: 3 });
  assert.deepEqual(trace, []);
});

test('INV-1: a metric of another department is the same metric.not_found as an unknown one', async () => {
  const { run } = update();
  const foreign = await run(viewerIn('00000000-0000-4000-8000-00000000000b' as never), id, { title: 'x', version: 3, confirmReset: false });
  assert.ok(!foreign.ok);
  assert.equal(foreign.error.code, 'metric.not_found');
  const unknown = await run(manager, brand<MetricId>('00000000-0000-4000-8000-0000000000b9'), { title: 'x', version: 3, confirmReset: false });
  assert.ok(!unknown.ok);
  assert.equal(unknown.error.code, 'metric.not_found');
});

test('update: locked quarter → period.locked, no right → access.forbidden, an administrator outside a department finds nothing', async () => {
  const lockedRes = await update({ periodGate: locked }).run(manager, id, { title: 'x', version: 3, confirmReset: false });
  assert.ok(!lockedRes.ok);
  assert.equal(lockedRes.error.code, 'period.locked');
  const denied = await update({ checker: denyAll }).run(manager, id, { title: 'x', version: 3, confirmReset: false });
  assert.ok(!denied.ok);
  assert.equal(denied.error.code, 'access.forbidden');
  const admin = await update().run(viewerIn(null, { isAdmin: true }), id, { title: 'x', version: 3, confirmReset: false });
  assert.ok(!admin.ok);
  assert.equal(admin.error.code, 'metric.not_found');
});

function remove(overrides: Partial<DeleteMetricDeps> = {}) {
  const trace: string[] = [];
  const recorder = recordingRecorder();
  const deps: DeleteMetricDeps = {
    metrics: fakeMetricRepository({
      lockInDepartment: async (d, mid) => metric(mid, d, { jobTitleIds: [dev], version: 4 }),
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
  return { run: makeDeleteMetric(deps), trace, recorder };
}

test('delete: archives and records; the reset covers every criterion of the assigned employees', async () => {
  const listener = fakeListener(affected);
  const { run, trace, recorder } = remove({ listeners: [listener] });
  const res = await run(manager, id, { version: 4, confirmReset: true });
  assert.ok(res.ok);
  assert.deepEqual(trace, ['archive']);
  assert.equal(listener.applied[0]?.criterionIds, null);
  assert.deepEqual(listener.applied[0]?.employees, { kind: 'only', jobTitleIds: [dev] });
  assert.deepEqual(recorder.changes.map((c) => c.kind), ['updated', 'deleted']);
});

test('INV-8: delete without confirmReset while answers exist is 409, the metric stays', async () => {
  const { run, trace } = remove({ listeners: [fakeListener(affected)] });
  const res = await run(manager, id, { version: 4, confirmReset: false });
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'metric.reset_confirmation_required');
  assert.deepEqual(trace, []);
});

test('delete: nothing answered yet, no confirmation needed; a stale version is a conflict; a foreign metric is not found', async () => {
  assert.ok((await remove().run(manager, id, { version: 4, confirmReset: false })).ok);
  const stale = await remove().run(manager, id, { version: 1, confirmReset: false });
  assert.ok(!stale.ok);
  assert.equal(stale.error.code, 'metric.version_conflict');
  const foreign = await remove({ metrics: fakeMetricRepository({ lockInDepartment: async () => null }) }).run(manager, id, { version: 4, confirmReset: false });
  assert.ok(!foreign.ok);
  assert.equal(foreign.error.code, 'metric.not_found');
});

