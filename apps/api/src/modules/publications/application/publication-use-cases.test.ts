import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ConflictError, NotFoundError } from '../../../shared/errors/index.js';
import { allow, denyAll, fixedClock, idem, memoryIdempotency, passthroughTx, recordingRecorder, viewerIn } from '../../../platform/extensions/testing/index.js';
import { brand, type CriterionId, type DepartmentId, type JobTitleId, type MetricId, type PeriodId, type ReviewId, type UserId } from '../../../shared/ids/index.js';
import { err, ok } from '../../../shared/result/index.js';
import type { MetricDto } from '../../metrics/ports/index.js';
import type { PeriodDto } from '../../periods/ports/index.js';
import type { ReviewForPublicationDto } from '../../reviews/ports/index.js';
import type { EmployeePayload, QuarterPayload } from '../domain/snapshot.js';
import { makeExportResults } from './export-results.js';
import { PERIOD_PUBLISH, RESULTS_EXPORT, RESULTS_READ_DEPARTMENT, RESULTS_READ_OWN } from './extensions/actions.js';
import { makeGetMyResult, type GetMyResultDeps } from './get-my-result.js';
import { makeGetReadiness } from './get-readiness.js';
import { makeGetTeamResults } from './get-team-results.js';
import type { SnapshotRecord, SnapshotRepository, SnapshotWrite } from './ports.js';
import { makePublishPeriod, type PublishPeriodDeps } from './publish-period.js';

const at = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const dept = brand<DepartmentId>(at(1));
const otherDept = brand<DepartmentId>(at(2));
const periodId = brand<PeriodId>(at(10));
const ann = brand<UserId>(at(21));
const bob = brand<UserId>(at(22));
const manager = viewerIn(dept, { id: brand<UserId>(at(30)) });
const annViewer = viewerIn(dept, { id: ann });
const jobTitle = brand<JobTitleId>(at(40));
const metricId = brand<MetricId>(at(50));
const criterionA = brand<CriterionId>(at(51));
const criterionB = brand<CriterionId>(at(52));

const SECRET_SCORE = 73.5;
const SECRET_COMMENT = 'secret-manager-comment';

const period = (overrides: Partial<PeriodDto> = {}): PeriodDto => ({
  id: periodId,
  departmentId: dept,
  year: 2026,
  quarter: 4,
  title: 'Q4 2026',
  startsOn: '2026-10-01',
  endsOn: '2026-12-31',
  deadlineOn: '2027-01-14',
  status: 'active',
  publishedAt: null,
  version: 1,
  ...overrides,
});

const metric: MetricDto = {
  id: metricId,
  departmentId: dept,
  title: 'Delivery',
  description: '',
  jobTitleIds: [],
  version: 1,
  criteria: [
    { id: criterionA, metricId, kind: 'fixed', title: 'On time', description: '', position: 0, weight: 60, source: null, weights: null, projectId: null, version: 1 },
    { id: criterionB, metricId, kind: 'fixed', title: 'Quality', description: '', position: 1, weight: 40, source: null, weights: null, projectId: null, version: 1 },
  ],
};

const review = (employeeId: UserId, overrides: Partial<ReviewForPublicationDto> = {}): ReviewForPublicationDto => ({
  reviewId: brand<ReviewId>(at(employeeId === ann ? 61 : 62)),
  employeeId,
  jobTitleId: jobTitle,
  jobTitleName: 'Developer',
  status: 'reviewed',
  version: 3,
  selfComment: 'mine',
  managerComment: SECRET_COMMENT,
  hasAssignedMetrics: true,
  hasManualCriterion: false,
  items: [
    { itemId: at(71), criterionId: criterionA, metricId, criterionTitle: 'On time', kind: 'fixed', title: null, projectId: null, projectName: null, size: null, weight: 60, counted: true, selfScore: 70, managerScore: SECRET_SCORE },
    { itemId: at(72), criterionId: criterionB, metricId, criterionTitle: 'Quality', kind: 'fixed', title: null, projectId: null, projectName: null, size: null, weight: 40, counted: true, selfScore: 80, managerScore: 90 },
  ],
  scoresComplete: true,
  selfComplete: true,
  percent: 80.1,
  ...overrides,
});

function world(s: { reviews?: ReviewForPublicationDto[]; period?: Partial<PeriodDto>; can?: string[]; marked?: 'ok' | 'locked' | 'published' | 'stale' } = {}) {
  const trace: string[] = [];
  const written: SnapshotWrite[] = [];
  const recorder = recordingRecorder();
  const current = period(s.period);
  const reviews = s.reviews ?? [review(ann), review(bob)];
  const employeeRows = new Map<string, SnapshotRecord<EmployeePayload>>();
  let quarterRow: SnapshotRecord<QuarterPayload> | null = null;

  const snapshots: SnapshotRepository = {
    withTx: () => snapshots,
    insert: async (input) => {
      trace.push('snapshot');
      written.push(input);
      quarterRow = { formulaVersion: input.formulaVersion, createdAt: input.createdAt, payload: input.quarter };
      for (const e of input.employees) employeeRows.set(e.employeeId, { formulaVersion: input.formulaVersion, createdAt: input.createdAt, payload: e.payload });
    },
    findQuarter: async (d) => (d === dept ? quarterRow : null),
    findEmployee: async (d, _p, employeeId) => (d === dept ? (employeeRows.get(employeeId) ?? null) : null),
    listEmployees: async (d) => (d === dept ? [...employeeRows.values()] : []),
  };

  const deps: PublishPeriodDeps & GetMyResultDeps = {
    snapshots,
    periods: { find: async (d) => (d === dept ? current : null), current: async () => current, participants: async () => [] },
    periodWrites: {
      lockForWriteInTx: async () => ok(current),
      markPublishedInTx: async (_tx, input) => {
        trace.push('mark');
        if (input.departmentId !== dept) return err(new NotFoundError('Period not found', {}, 'period.not_found'));
        if (s.marked === 'published') return err(new ConflictError('Period is already published', {}, 'period.already_published'));
        if (s.marked === 'stale') return err(new ConflictError('stale', { currentVersion: 9 }, 'period.version_conflict'));
        return ok({ ...current, status: 'published', publishedAt: input.now, version: current.version + 1 });
      },
    },
    reviews: { listForPeriodInTx: async () => (trace.push('read-reviews'), reviews) },
    ownStatus: { statusOf: async (_d, _p, employeeId) => (employeeId === ann ? 'submitted' : null) },
    metrics: { forJobTitle: async () => [metric], listForDepartment: async () => [metric], criterionIdsOf: async () => [] },
    employees: {
      findMany: async () => [
        { id: ann, displayName: 'Ann', version: 1 },
        { id: bob, displayName: 'Bob', version: 1 },
      ],
    },
    checker: allow(...(s.can ?? [PERIOD_PUBLISH, RESULTS_READ_OWN, RESULTS_READ_DEPARTMENT, RESULTS_EXPORT])),
    recorder,
    idempotency: memoryIdempotency(),
    runInTx: passthroughTx,
    clock: fixedClock(),
  };
  return { deps, trace, written, recorder, snapshots };
}

// --- periodsPublish -----------------------------------------------------------------------------

test('publish: the quarter is locked and flipped first, readiness is checked under that lock, then the snapshot and the history row', async () => {
  const w = world();
  const res = await makePublishPeriod(w.deps)(manager, periodId, { version: 1 }, idem());
  assert.ok(res.ok, JSON.stringify(!res.ok && res.error));
  assert.equal(res.value.status, 'published');
  assert.deepEqual(w.trace, ['mark', 'read-reviews', 'snapshot']);

  const [write] = w.written;
  assert.equal(write?.formulaVersion, 'weighted-v1');
  assert.equal(write?.createdBy, manager.id);
  assert.equal(write?.departmentId, dept);
  assert.equal(write?.employees.length, 2);
  // (60 × 73.5 + 40 × 90) / 100
  assert.equal(write?.employees[0]?.payload.total, 80.1);

  const change = w.recorder.changes[0];
  assert.deepEqual([change?.recordType, change?.kind, change?.departmentId, change?.recordVersion], ['period', 'published', dept, 2]);
  assert.ok(!JSON.stringify(change?.delta).includes(SECRET_COMMENT));
});

test('publish: not ready → period.not_ready with the reason in meta, and the snapshot is never written', async () => {
  const w = world({ reviews: [review(ann), review(bob, { status: 'submitted' })] });
  const res = await makePublishPeriod(w.deps)(manager, periodId, { version: 1 }, idem());
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'period.not_ready');
  assert.deepEqual(res.error.context, { ready: false, reason: 'review_not_reviewed', action: 'review', employeeId: bob, employeeName: 'Bob' });
  assert.ok(!w.trace.includes('snapshot'));
  assert.deepEqual(w.recorder.changes, []);
});

test('publish: no period.publish → access.forbidden, nothing touched', async () => {
  const w = world();
  const res = await makePublishPeriod({ ...w.deps, checker: denyAll })(manager, periodId, { version: 1 }, idem());
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'access.forbidden');
  assert.deepEqual(w.trace, []);
});

test('INV-1: a viewer outside any department, or of another one, gets period.not_found', async () => {
  const w = world();
  const outside = await makePublishPeriod(w.deps)(viewerIn(null), periodId, { version: 1 }, idem());
  assert.ok(!outside.ok);
  assert.equal(outside.error.code, 'period.not_found');
  const foreign = await makePublishPeriod(w.deps)(viewerIn(otherDept), periodId, { version: 1 }, idem());
  assert.ok(!foreign.ok);
  assert.equal(foreign.error.code, 'period.not_found');
  assert.ok(!w.trace.includes('snapshot'));
});

test('publish: already published and a stale version are refused as the periods module says, before any snapshot', async () => {
  for (const [marked, code] of [['published', 'period.already_published'], ['stale', 'period.version_conflict']] as const) {
    const w = world({ marked });
    const res = await makePublishPeriod(w.deps)(manager, periodId, { version: 1 }, idem());
    assert.ok(!res.ok);
    assert.equal(res.error.code, code);
    assert.deepEqual(w.trace, ['mark']);
  }
});

test('publish: a failure of the snapshot write propagates (the transaction rolls back), it is not a Result', async () => {
  const w = world();
  const broken = { ...w.snapshots, insert: async () => { throw new Error('disk full'); } };
  await assert.rejects(() => makePublishPeriod({ ...w.deps, snapshots: { ...broken, withTx: () => broken } })(manager, periodId, { version: 1 }, idem()), /disk full/);
  assert.deepEqual(w.recorder.changes, [], 'no history row without the snapshot');
});

test('INV-6: the same key and body replays the answer without a second publication; another body with the key is idempotency.mismatch', async () => {
  const w = world();
  const publish = makePublishPeriod(w.deps);
  const first = await publish(manager, periodId, { version: 1 }, idem('key-0000-0001', 'h1'));
  assert.ok(first.ok);
  const replay = await publish(manager, periodId, { version: 1 }, idem('key-0000-0001', 'h1'));
  assert.ok(replay.ok);
  assert.equal(w.written.length, 1);
  assert.equal(w.trace.filter((t) => t === 'mark').length, 1);
  const mismatch = await publish(manager, periodId, { version: 2 }, idem('key-0000-0001', 'h2'));
  assert.ok(!mismatch.ok);
  assert.equal(mismatch.error.code, 'idempotency.mismatch');
});

// --- periodsReadiness ---------------------------------------------------------------------------

test('readiness: a plain answer, never an error; a published quarter is ready; a foreign one is 404', async () => {
  const w = world({ reviews: [review(ann, { scoresComplete: false })] });
  const readiness = makeGetReadiness(w.deps);
  const notReady = await readiness(manager, periodId);
  assert.ok(notReady.ok);
  assert.deepEqual(notReady.value, { ready: false, reason: 'scores_incomplete', action: 'review', employeeId: ann, employeeName: 'Ann' });

  const published = await makeGetReadiness(world({ period: { status: 'published' } }).deps)(manager, periodId);
  assert.ok(published.ok);
  assert.deepEqual(published.value, { ready: true });

  const foreign = await readiness(viewerIn(otherDept), periodId);
  assert.ok(!foreign.ok);
  assert.equal(foreign.error.code, 'period.not_found');
  const forbidden = await makeGetReadiness({ ...w.deps, checker: allow() })(manager, periodId);
  assert.ok(!forbidden.ok);
  assert.equal(forbidden.error.code, 'access.forbidden');
});

// --- resultsMe ----------------------------------------------------------------------------------

test('INV-3: before publication resultsMe is the status and nothing else — the snapshots and the sheets with the scores are not even asked', async () => {
  const w = world();
  const res = await makeGetMyResult(w.deps)(annViewer, periodId);
  assert.ok(res.ok);
  assert.deepEqual(res.value, { published: false, reviewStatus: 'submitted' });
  const text = JSON.stringify(res.value);
  for (const secret of [String(SECRET_SCORE), SECRET_COMMENT, 'total', 'percent', 'managerScore']) assert.ok(!text.includes(secret));
  assert.deepEqual(w.trace, [], 'nothing of the manager side was read');
});

test('resultsMe: published → the employee\'s own frozen row: percent, breakdown, comments, items with the manager scores', async () => {
  const w = world();
  assert.ok((await makePublishPeriod(w.deps)(manager, periodId, { version: 1 }, idem())).ok);
  const mine = makeGetMyResult({ ...w.deps, periods: { ...w.deps.periods, find: async () => period({ status: 'published' }) } });
  const res = await mine(annViewer, periodId);
  assert.ok(res.ok);
  assert.ok(res.value.published);
  assert.equal(res.value.total, 80.1);
  assert.equal(res.value.formulaVersion, 'weighted-v1');
  assert.equal(res.value.managerComment, SECRET_COMMENT);
  assert.deepEqual(res.value.perMetric, [{ metricId, title: 'Delivery', score: 80.1, weightPercent: 100, contribution: 80.1 }]);
  assert.deepEqual(res.value.items.map((i) => i.managerScore), [SECRET_SCORE, 90]);
});

test('resultsMe: a colleague\'s row is not reachable — the repository is asked for the viewer\'s own id', async () => {
  const w = world();
  assert.ok((await makePublishPeriod(w.deps)(manager, periodId, { version: 1 }, idem())).ok);
  const asked: string[] = [];
  const spy = { ...w.snapshots, findEmployee: async (d: DepartmentId, p: PeriodId, e: UserId) => (asked.push(e), w.snapshots.findEmployee(d, p, e)) };
  const mine = makeGetMyResult({ ...w.deps, snapshots: spy, periods: { ...w.deps.periods, find: async () => period({ status: 'published' }) } });
  const res = await mine(viewerIn(dept, { id: brand<UserId>(at(99)) }), periodId);
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'results.not_found');
  assert.deepEqual(asked, [at(99)]);
});

test('resultsMe: no results.read.own → access.forbidden; foreign quarter, non-participant and outside a department → results.not_found', async () => {
  const w = world();
  const forbidden = await makeGetMyResult({ ...w.deps, checker: denyAll })(annViewer, periodId);
  assert.ok(!forbidden.ok);
  assert.equal(forbidden.error.code, 'access.forbidden');
  for (const viewer of [viewerIn(otherDept, { id: ann }), viewerIn(dept, { id: bob }), viewerIn(null)]) {
    const res = await makeGetMyResult(w.deps)(viewer, periodId);
    assert.ok(!res.ok);
    assert.equal(res.error.code, 'results.not_found');
  }
});

// --- resultsTeam and resultsExport ----------------------------------------------------------------

test('resultsTeam: an active quarter is worked out live from the sheets (percent from reviews), nothing is stored', async () => {
  const w = world({ reviews: [review(bob, { percent: null, status: 'draft' }), review(ann)] });
  const res = await makeGetTeamResults(w.deps)(manager, periodId);
  assert.ok(res.ok);
  assert.equal(res.value.status, 'active');
  assert.equal(res.value.publishedAt, null);
  assert.deepEqual(res.value.members.map((m) => [m.displayName, m.status, m.percent]), [['Ann', 'reviewed', 80.1], ['Bob', 'draft', null]]);
  assert.deepEqual(w.written, []);
});

test('resultsTeam: a published quarter is read from the snapshot, whatever the live sheets say now', async () => {
  const w = world();
  assert.ok((await makePublishPeriod(w.deps)(manager, periodId, { version: 1 }, idem())).ok);
  const changed = [review(ann, { percent: 1, status: 'draft' })];
  const res = await makeGetTeamResults({
    ...w.deps,
    reviews: { listForPeriodInTx: async () => changed },
    periods: { ...w.deps.periods, find: async () => period({ status: 'published' }) },
  })(manager, periodId);
  assert.ok(res.ok);
  assert.equal(res.value.status, 'published');
  assert.deepEqual(res.value.members.map((m) => [m.displayName, m.status, m.percent]), [['Ann', 'reviewed', 80.1], ['Bob', 'reviewed', 80.1]]);
});

test('resultsTeam and resultsExport: an employee is refused (403); another department is period.not_found', async () => {
  const w = world();
  const asEmployee = allow(RESULTS_READ_OWN);
  const team = await makeGetTeamResults({ ...w.deps, checker: asEmployee })(annViewer, periodId);
  assert.ok(!team.ok);
  assert.equal(team.error.code, 'access.forbidden');
  const csv = await makeExportResults({ ...w.deps, checker: asEmployee })(annViewer, periodId);
  assert.ok(!csv.ok);
  assert.equal(csv.error.code, 'access.forbidden');
  const foreign = await makeGetTeamResults(w.deps)(viewerIn(otherDept), periodId);
  assert.ok(!foreign.ok);
  assert.equal(foreign.error.code, 'period.not_found');
});

test('resultsExport: the CSV of the team table, file named after the quarter', async () => {
  const w = world({ reviews: [review(ann)] });
  const res = await makeExportResults(w.deps)(manager, periodId);
  assert.ok(res.ok);
  assert.equal(res.value.filename, 'results-2026-q4.csv');
  assert.equal(res.value.csv, '﻿employee,job_title,status,percent\r\nAnn,Developer,reviewed,80.1\r\n');
});
