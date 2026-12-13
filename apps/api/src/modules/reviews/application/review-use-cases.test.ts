import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allow, denyAll, fixedClock, passthroughTx, recordingRecorder, viewerIn } from '../../../platform/extensions/testing/index.js';
import { ConflictError } from '../../../shared/errors/index.js';
import { brand, type ProjectId, type ReviewId } from '../../../shared/ids/index.js';
import { err, ok } from '../../../shared/result/index.js';
import { fixedItemId } from '../domain/sheet.js';
import { REVIEW_RETURN, REVIEW_SCORE, REVIEW_SELF_WRITE, RESULTS_READ_DEPARTMENT } from './extensions/actions.js';
import { makeFinishReview } from './finish-review.js';
import { makeGetMyReview } from './get-my-review.js';
import { makeGetReview } from './get-review.js';
import { makeListReviews } from './list-reviews.js';
import { fixedCriterion, ids, manualCriterion, memoryReviewRepository, metricDto, periodDto, review, row, type FakeReviews } from './repository-fake.js';
import { makeReturnReview } from './return-review.js';
import { makeSaveScores } from './save-scores.js';
import { makeSaveSelf } from './save-self.js';
import { makeSubmitSelf } from './submit-self.js';
import type { MetricDto } from '../../metrics/ports/index.js';
import type { PeriodDto } from '../../periods/ports/index.js';
import type { ManagerReviewRecord } from './ports.js';

const employee = viewerIn(ids.department, { id: ids.employee });
const manager = viewerIn(ids.department, { id: ids.manager });
const foreignManager = viewerIn(ids.otherDepartment, { id: ids.manager });
const locked = { lockForWriteInTx: async () => err(new ConflictError('Period is published', {}, 'period.locked')) };

const [fixedA, fixedB, manual] = [fixedCriterion(ids.fixedA, 60), fixedCriterion(ids.fixedB, 40), manualCriterion(ids.manual)];
const fixedOnly = metricDto([fixedA, fixedB]);
const withManual = metricDto([fixedA, manualCriterion(ids.manual)]);
void manual;

const itemA = fixedItemId(ids.review, ids.fixedA);
const itemB = fixedItemId(ids.review, ids.fixedB);
// A manager score that cannot be mistaken for anything else in a JSON text.
const SECRET = 73.5;

interface Setup {
  records?: ManagerReviewRecord[];
  metrics?: MetricDto[];
  period?: Partial<PeriodDto>;
  can?: string[];
  periodWrites?: { lockForWriteInTx: (...a: never[]) => Promise<unknown> };
  knownProjects?: string[];
}

function world(s: Setup = {}) {
  const reviews: FakeReviews = memoryReviewRepository(s.records ?? [review()]);
  const recorder = recordingRecorder();
  const period = periodDto(s.period);
  const deps = {
    reviews,
    periods: {
      find: async (d: typeof ids.department) => (d === ids.department ? period : null),
      current: async () => period,
      participants: async () => [{ employeeId: ids.employee, jobTitleId: ids.jobTitle }],
    },
    periodWrites: (s.periodWrites ?? { lockForWriteInTx: async () => ok(period) }) as never,
    metrics: {
      forJobTitle: async () => s.metrics ?? [fixedOnly],
      listForDepartment: async () => s.metrics ?? [fixedOnly],
      criterionIdsOf: async () => [],
    },
    projects: {
      exists: async (_d: typeof ids.department, id: ProjectId) => (s.knownProjects ?? []).includes(id),
      namesOf: async () => [{ id: ids.project, name: 'Apollo' }],
    },
    employees: { findMany: async () => [{ id: ids.employee, displayName: 'Ada Lovelace', version: 3 }] },
    jobTitles: { find: async () => ({ id: ids.jobTitle, departmentId: ids.department, name: 'Developer' }) },
    weights: { listForDepartment: async () => [{ id: ids.weight as never, departmentId: ids.department, name: 'M', percent: 15 }] },
    checker: allow(...(s.can ?? [REVIEW_SELF_WRITE, REVIEW_SCORE, REVIEW_RETURN, RESULTS_READ_DEPARTMENT])),
    recorder,
    runInTx: passthroughTx,
    clock: fixedClock(),
  };
  return { deps, reviews, recorder };
}

const reviewId = ids.review;
const stored = (w: ReturnType<typeof world>) => w.reviews.state.get(reviewId);

// --- reviewsSelfSave ----------------------------------------------------------------------------

test('self save: answers are stored (zero included), the version moves, the history gets a row without any text', async () => {
  const w = world();
  const res = await makeSaveSelf(w.deps)(employee, reviewId, {
    version: 1,
    selfComment: ' my words ',
    items: [{ id: 'ignored-for-fixed', criterionId: ids.fixedA, title: null, projectId: null, weightId: null, selfScore: 0 }],
  });
  assert.ok(res.ok, JSON.stringify(!res.ok && res.error));
  assert.equal(stored(w)?.header.version, 2);
  assert.equal(stored(w)?.header.selfComment, 'my words');
  assert.deepEqual(stored(w)?.items.map((i) => [i.id, i.selfScore]), [[itemA, 0]]);
  assert.equal(res.value.version, 2);
  const change = w.recorder.changes[0];
  assert.equal(change?.recordType, 'review');
  assert.equal(change?.kind, 'updated');
  assert.equal(change?.departmentId, ids.department);
  assert.ok(!JSON.stringify(change?.delta).includes('my words'));
});

test('self save: no review.self.write → access.forbidden, nothing written', async () => {
  const w = world({ can: [] });
  const res = await makeSaveSelf({ ...w.deps, checker: denyAll })(employee, reviewId, { version: 1, items: [] });
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'access.forbidden');
  assert.deepEqual(w.reviews.trace, []);
});

test('INV-1: a review of another department, or of another employee, is review.not_found', async () => {
  const w = world();
  const foreign = await makeSaveSelf(w.deps)(viewerIn(ids.otherDepartment, { id: ids.employee }), reviewId, { version: 1, items: [] });
  assert.ok(!foreign.ok);
  assert.equal(foreign.error.code, 'review.not_found');
  const colleague = await makeSaveSelf(w.deps)(viewerIn(ids.department, { id: ids.otherEmployee }), reviewId, { version: 1, items: [] });
  assert.ok(!colleague.ok);
  assert.equal(colleague.error.code, 'review.not_found');
  assert.deepEqual(w.reviews.trace, []);
});

test('INV-5: a stale version is review.version_conflict with currentVersion, nothing written', async () => {
  const w = world({ records: [review({ version: 4 })] });
  const res = await makeSaveSelf(w.deps)(employee, reviewId, { version: 3, items: [] });
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'review.version_conflict');
  assert.equal((res.error.context as { currentVersion: number }).currentVersion, 4);
  assert.ok(!w.reviews.trace.includes('applyItems'));
});

test('self save: after submission the employee cannot edit (review.self_locked, meta.status)', async () => {
  for (const status of ['submitted', 'reviewed'] as const) {
    const w = world({ records: [review({ status, submittedAt: new Date(), reviewedAt: status === 'reviewed' ? new Date() : null })] });
    const res = await makeSaveSelf(w.deps)(employee, reviewId, { version: 1, items: [] });
    assert.ok(!res.ok);
    assert.equal(res.error.code, 'review.self_locked');
    assert.equal((res.error.context as { status: string }).status, status);
  }
});

test('INV-2: a published quarter refuses every write with period.locked', async () => {
  const w = world({ periodWrites: locked });
  const res = await makeSaveSelf(w.deps)(employee, reviewId, { version: 1, items: [] });
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'period.locked');
  assert.ok(!w.reviews.trace.includes('update'));
});

test('self save: a project that is not of the department is review.item_invalid (project_unknown)', async () => {
  const w = world({ metrics: [metricDto([manualCriterion(ids.manual, 'projects')])] });
  const res = await makeSaveSelf(w.deps)(employee, reviewId, {
    version: 1,
    items: [{ id: '00000000-0000-4000-8000-0000000000aa', criterionId: ids.manual, title: null, projectId: ids.project, weightId: ids.weight, selfScore: 50 }],
  });
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'review.item_invalid');
  assert.equal((res.error.context as { rule: string }).rule, 'project_unknown');
  assert.ok(!w.reviews.trace.includes('applyItems'));
});

test('self save: a position id that belongs to another review is review.item_invalid (id_taken), the transaction is abandoned', async () => {
  const taken = row('00000000-0000-4000-8000-0000000000aa', ids.manual, { title: 'theirs' });
  const other = { header: { ...review().header, id: brand<ReviewId>('00000000-0000-4000-8000-0000000000d2'), employeeId: ids.otherEmployee }, items: [taken], metricIds: [] };
  const w = world({ records: [review(), other], metrics: [metricDto([manualCriterion(ids.manual)])] });
  const res = await makeSaveSelf(w.deps)(employee, reviewId, {
    version: 1,
    items: [{ id: taken.id, criterionId: ids.manual, title: 'mine', projectId: null, weightId: ids.weight, selfScore: 1 }],
  });
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'review.item_invalid');
  assert.equal((res.error.context as { rule: string }).rule, 'id_taken');
});

// --- INV-3 ----------------------------------------------------------------------------------

const scoredRecord = (status: 'draft' | 'submitted' = 'submitted') =>
  review(
    { status, managerComment: 'secret comment', selfComment: 'mine', submittedAt: new Date() },
    [
      row(itemA, ids.fixedA, { selfScore: 80, managerScore: SECRET }),
      row(itemB, ids.fixedB, { selfScore: 90, managerScore: 55.25 }),
    ],
  );

function assertNoManagerData(body: unknown) {
  const text = JSON.stringify(body);
  for (const key of ['managerScore', 'managerComment', 'percent', 'total', 'perMetric']) assert.ok(!text.includes(`"${key}"`), `the employee's answer carries "${key}"`);
  for (const value of [String(SECRET), '55.25', 'secret comment']) assert.ok(!text.includes(value), `the employee's answer carries ${value}`);
}

test('INV-3: reviewsMine, reviewsGet, self save and self submit never carry the manager score, comment or percent', async () => {
  const w = world({ records: [scoredRecord('draft')] });
  const mine = await makeGetMyReview(w.deps)(employee, ids.period);
  assert.ok(mine.ok);
  assertNoManagerData(mine.value);
  assert.equal(mine.value.selfComment, 'mine');
  assert.equal(mine.value.metrics[0]?.criteria[0]?.kind, 'fixed');

  const got = await makeGetReview({ ...w.deps, checker: allow(REVIEW_SELF_WRITE) })(employee, reviewId);
  assert.ok(got.ok);
  assertNoManagerData(got.value);

  const saved = await makeSaveSelf(w.deps)(employee, reviewId, {
    version: 1,
    items: [{ id: itemA, criterionId: ids.fixedA, title: null, projectId: null, weightId: null, selfScore: 81 }, { id: itemB, criterionId: ids.fixedB, title: null, projectId: null, weightId: null, selfScore: 91 }],
  });
  assert.ok(saved.ok);
  assertNoManagerData(saved.value);
  assert.equal(stored(w)?.items.find((i) => i.id === itemA)?.managerScore, SECRET, 'the save kept the manager score in storage');

  const submitted = await makeSubmitSelf(w.deps)(employee, reviewId, { version: 2 });
  assert.ok(submitted.ok);
  assertNoManagerData(submitted.value);
});

test('INV-3: the manager gets all of it — scores, comment, percent', async () => {
  const w = world({ records: [scoredRecord()] });
  const res = await makeGetReview(w.deps)(manager, reviewId);
  assert.ok(res.ok);
  const body = res.value as { managerComment: string; percent: number; metrics: { items: { managerScore: number }[] }[] };
  assert.equal(body.managerComment, 'secret comment');
  assert.equal(body.metrics[0]?.items[0]?.managerScore, SECRET);
  assert.equal(body.percent, 66.2); // (60×73.5 + 40×55.25) / 100 = 66.2
});

test('reviewsGet: a viewer with neither action, and an employee asking for a colleague\'s review, get the same 404', async () => {
  const w = world({ records: [scoredRecord()] });
  const nobody = await makeGetReview({ ...w.deps, checker: denyAll })(employee, reviewId);
  const colleague = await makeGetReview({ ...w.deps, checker: allow(REVIEW_SELF_WRITE) })(viewerIn(ids.department, { id: ids.otherEmployee }), reviewId);
  const unknown = await makeGetReview({ ...w.deps, checker: allow(REVIEW_SELF_WRITE) })(employee, brand<ReviewId>('00000000-0000-4000-8000-0000000000ff'));
  for (const res of [nobody, colleague, unknown]) {
    assert.ok(!res.ok);
    assert.equal(res.error.code, 'review.not_found');
  }
  assert.deepEqual([nobody, colleague, unknown].map((r) => !r.ok && r.error.message), ['Review not found', 'Review not found', 'Review not found']);
});

test('INV-1: a manager of another department gets review.not_found for a review that exists', async () => {
  const w = world({ records: [scoredRecord()] });
  const res = await makeGetReview(w.deps)(foreignManager, reviewId);
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'review.not_found');
});

test('reviewsMine: a review that is not opened is review.not_found; the manager has no self-assessment', async () => {
  const w = world({ records: [] });
  const none = await makeGetMyReview(w.deps)(employee, ids.period);
  assert.ok(!none.ok);
  assert.equal(none.error.code, 'review.not_found');
  const denied = await makeGetMyReview({ ...w.deps, checker: allow(REVIEW_SCORE) })(manager, ids.period);
  assert.ok(!denied.ok);
  assert.equal(denied.error.code, 'access.forbidden');
});

// --- reviewsSelfSubmit ------------------------------------------------------------------------

test('submit: an unanswered fixed criterion is review.self_incomplete with meta.missing; a manual metric with no position blocks nothing', async () => {
  const w = world({ metrics: [withManual] });
  const res = await makeSubmitSelf(w.deps)(employee, reviewId, { version: 1 });
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'review.self_incomplete');
  assert.deepEqual((res.error.context as { missing: unknown[] }).missing, [{ criterionId: ids.fixedA, itemId: itemA }]);
  assert.equal(stored(w)?.header.status, 'draft');
});

test('submit: draft → submitted, the reason of the earlier return is cleared, the history says submitted', async () => {
  const w = world({ records: [review({ returnComment: 'redo it' }, [row(itemA, ids.fixedA, { selfScore: 70 }), row(itemB, ids.fixedB, { selfScore: 0 })])] });
  const res = await makeSubmitSelf(w.deps)(employee, reviewId, { version: 1 });
  assert.ok(res.ok, JSON.stringify(!res.ok && res.error));
  assert.equal(res.value.status, 'submitted');
  assert.equal(res.value.returnReason, null);
  assert.equal(stored(w)?.header.status, 'submitted');
  assert.equal(stored(w)?.header.returnComment, null);
  assert.equal(stored(w)?.header.submittedAt?.toISOString(), '2026-12-01T10:00:00.000Z');
  assert.deepEqual(w.recorder.changes.map((c) => c.kind), ['submitted']);
});

test('submit: twice is review.self_locked, not a silent second submit', async () => {
  const w = world({ records: [review({ status: 'submitted', submittedAt: new Date() })] });
  const res = await makeSubmitSelf(w.deps)(employee, reviewId, { version: 1 });
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'review.self_locked');
});

// --- reviewsScoresSave --------------------------------------------------------------------------

test('scores: a fixed-only employee can be scored even in draft; zero is stored, null clears; the status does not change', async () => {
  const w = world();
  const res = await makeSaveScores(w.deps)(manager, reviewId, {
    version: 1,
    managerComment: 'good',
    scores: [{ itemId: itemA, score: 0 }, { itemId: itemB, score: 90 }],
  });
  assert.ok(res.ok, JSON.stringify(!res.ok && res.error));
  assert.deepEqual(stored(w)?.items.map((i) => [i.id, i.managerScore]).sort(), [[itemA, 0], [itemB, 90]].sort());
  assert.equal(stored(w)?.header.status, 'draft');
  assert.equal(stored(w)?.header.managerComment, 'good');
  assert.equal(res.value.percent, 36); // (60×0 + 40×90) / 100

  const cleared = await makeSaveScores(w.deps)(manager, reviewId, { version: 2, scores: [{ itemId: itemB, score: null }] });
  assert.ok(cleared.ok);
  assert.equal(stored(w)?.items.find((i) => i.id === itemB)?.managerScore, null);
  assert.equal(cleared.value.percent, 0, 'the zero still counts');
});

test('scores: the self-assessment is optional, so a manual criterion can be scored straight from draft', async () => {
  const position = row('00000000-0000-4000-8000-0000000000aa', ids.manual, { position: 1, title: 'Work', weightId: ids.weight, weight: 15 });
  const w = world({ metrics: [withManual], records: [review({ status: 'draft' }, [position])] });
  const res = await makeSaveScores(w.deps)(manager, reviewId, { version: 1, scores: [{ itemId: position.id, score: 80 }] });
  assert.ok(res.ok, JSON.stringify(!res.ok && res.error));
  assert.equal(stored(w)?.items.find((i) => i.id === position.id)?.managerScore, 80);
});

test('scores: the manager adds a position of a container criterion and scores it in the same request', async () => {
  const w = world({ metrics: [withManual] });
  const id = '00000000-0000-4000-8000-0000000000bb';
  const res = await makeSaveScores(w.deps)(manager, reviewId, {
    version: 1,
    positions: [{ id, criterionId: ids.manual, title: ' Release ', projectId: null, weightId: ids.weight }],
    scores: [{ itemId: id, score: 90 }],
  });
  assert.ok(res.ok, JSON.stringify(!res.ok && res.error));
  const saved = stored(w)?.items.find((i) => i.id === id);
  assert.deepEqual([saved?.title, saved?.weight, saved?.addedBy, saved?.managerScore], ['Release', 15, 'manager', 90]);
  const added = res.value.metrics.flatMap((m) => m.items).find((i) => i.id === id);
  assert.deepEqual([added?.weightId, added?.weight, added?.addedBy], [ids.weight, 15, 'manager']);
});

test('scores: a position with a weight outside the dictionary, or an unknown project, is review.item_invalid and nothing is written', async () => {
  const w = world({ metrics: [withManual] });
  const id = '00000000-0000-4000-8000-0000000000bb';
  const unknown = await makeSaveScores(w.deps)(manager, reviewId, {
    version: 1,
    positions: [{ id, criterionId: ids.manual, title: 'x', projectId: null, weightId: '00000000-0000-4000-8000-0000000000ee' }],
    scores: [],
  });
  assert.ok(!unknown.ok);
  assert.equal((unknown.error.context as { rule: string }).rule, 'weight_unknown');
  const projects = world({ metrics: [metricDto([manualCriterion(ids.manual, 'projects')])] });
  const foreign = await makeSaveScores(projects.deps)(manager, reviewId, {
    version: 1,
    positions: [{ id, criterionId: ids.manual, title: null, projectId: ids.project, weightId: ids.weight }],
    scores: [],
  });
  assert.ok(!foreign.ok);
  assert.equal((foreign.error.context as { rule: string }).rule, 'project_unknown');
  assert.ok(!w.reviews.trace.includes('applyItems'));
});

test('scores: an unknown item, a score outside 0–100 and a repeated item are refused, nothing written', async () => {
  const w = world();
  const unknown = await makeSaveScores(w.deps)(manager, reviewId, { version: 1, scores: [{ itemId: '00000000-0000-4000-8000-0000000000ee', score: 5 }] });
  assert.ok(!unknown.ok);
  assert.equal(unknown.error.code, 'review.item_invalid');
  const range = await makeSaveScores(w.deps)(manager, reviewId, { version: 1, scores: [{ itemId: itemA, score: 101 }] });
  assert.ok(!range.ok);
  assert.equal(range.error.code, 'validation.invalid');
  const twice = await makeSaveScores(w.deps)(manager, reviewId, { version: 1, scores: [{ itemId: itemA, score: 1 }, { itemId: itemA, score: 2 }] });
  assert.ok(!twice.ok);
  assert.equal(twice.error.code, 'review.item_invalid');
  assert.ok(!w.reviews.trace.includes('applyItems'));
});

test('scores: the employee (no review.score) is refused; a stale version conflicts; a published quarter is locked', async () => {
  const w = world();
  const denied = await makeSaveScores({ ...w.deps, checker: allow(REVIEW_SELF_WRITE) })(employee, reviewId, { version: 1, scores: [] });
  assert.ok(!denied.ok);
  assert.equal(denied.error.code, 'access.forbidden');
  const stale = await makeSaveScores(w.deps)(manager, reviewId, { version: 9, scores: [] });
  assert.ok(!stale.ok);
  assert.equal(stale.error.code, 'review.version_conflict');
  const published = await makeSaveScores({ ...world({ periodWrites: locked }).deps })(manager, reviewId, { version: 1, scores: [] });
  assert.ok(!published.ok);
  assert.equal(published.error.code, 'period.locked');
});

// --- reviewsFinish -------------------------------------------------------------------------------

test('finish: a missing score is review.scores_incomplete naming the item', async () => {
  const w = world({ records: [review({}, [row(itemA, ids.fixedA, { managerScore: 90 })])] });
  const res = await makeFinishReview(w.deps)(manager, reviewId, { version: 1 });
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'review.scores_incomplete');
  assert.deepEqual((res.error.context as { missing: string[] }).missing, [itemB]);
  assert.equal(stored(w)?.header.status, 'draft');
});

test('finish: every score present (zero among them) → reviewed, reviewedAt set, history says reviewed; a second finish is review.invalid_state', async () => {
  const w = world({ records: [review({}, [row(itemA, ids.fixedA, { managerScore: 0 }), row(itemB, ids.fixedB, { managerScore: 100 })])] });
  const res = await makeFinishReview(w.deps)(manager, reviewId, { version: 1 });
  assert.ok(res.ok, JSON.stringify(!res.ok && res.error));
  assert.equal(res.value.status, 'reviewed');
  assert.equal(stored(w)?.header.reviewedAt?.toISOString(), '2026-12-01T10:00:00.000Z');
  assert.deepEqual(w.recorder.changes.map((c) => c.kind), ['reviewed']);
  const again = await makeFinishReview(w.deps)(manager, reviewId, { version: 2 });
  assert.ok(!again.ok);
  assert.equal(again.error.code, 'review.invalid_state');
});

test('finish: a manual criterion can be finished straight from draft; nothing to score at all → review.scores_incomplete', async () => {
  const w = world({ metrics: [withManual] });
  const early = await makeFinishReview(w.deps)(manager, reviewId, { version: 1 });
  assert.ok(!early.ok);
  assert.equal(early.error.code, 'review.scores_incomplete', 'draft is not what stops it; the missing score is');
  const empty = world({ metrics: [metricDto([manualCriterion(ids.manual)])], records: [review({ status: 'submitted', submittedAt: new Date() })] });
  const res = await makeFinishReview(empty.deps)(manager, reviewId, { version: 1 });
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'review.scores_incomplete');
  assert.deepEqual((res.error.context as { missing: string[] }).missing, []);
});

// --- reviewsReturn -------------------------------------------------------------------------------

const reviewed = () =>
  review(
    { status: 'reviewed', submittedAt: new Date(), reviewedAt: new Date(), managerComment: 'well done', selfComment: 'mine' },
    [row(itemA, ids.fixedA, { selfScore: 80, managerScore: 90 }), row(itemB, ids.fixedB, { selfScore: 70, managerScore: 100 })],
  );

test('return: from reviewed — scores and the manager comment are cleared, the employee\'s answers stay, the reason is kept for the employee', async () => {
  const w = world({ records: [reviewed()] });
  const res = await makeReturnReview(w.deps)(manager, reviewId, { version: 1, reason: '  redo block B  ' });
  assert.ok(res.ok, JSON.stringify(!res.ok && res.error));
  const after = stored(w);
  assert.equal(after?.header.status, 'draft');
  assert.equal(after?.header.managerComment, '');
  assert.equal(after?.header.returnComment, 'redo block B');
  assert.equal(after?.header.submittedAt, null);
  assert.equal(after?.header.reviewedAt, null);
  assert.deepEqual(after?.items.map((i) => [i.selfScore, i.managerScore]), [[80, null], [70, null]]);
  assert.deepEqual(w.recorder.changes.map((c) => c.kind), ['returned']);
  assert.ok(!JSON.stringify(w.recorder.changes[0]?.delta).includes('redo block B'));

  const own = await makeGetMyReview(w.deps)(employee, ids.period);
  assert.ok(own.ok);
  assert.equal(own.value.returnReason, 'redo block B');
  assertNoManagerData(own.value);
});

test('return: an empty reason is review.return_reason_required; from draft is review.invalid_state; the employee cannot return', async () => {
  const w = world({ records: [reviewed()] });
  const blank = await makeReturnReview(w.deps)(manager, reviewId, { version: 1, reason: '   ' });
  assert.ok(!blank.ok);
  assert.equal(blank.error.code, 'review.return_reason_required');
  const fromDraft = await makeReturnReview(world().deps)(manager, reviewId, { version: 1, reason: 'x' });
  assert.ok(!fromDraft.ok);
  assert.equal(fromDraft.error.code, 'review.invalid_state');
  const denied = await makeReturnReview({ ...w.deps, checker: allow(REVIEW_SELF_WRITE) })(employee, reviewId, { version: 1, reason: 'x' });
  assert.ok(!denied.ok);
  assert.equal(denied.error.code, 'access.forbidden');
  assert.equal(stored(w)?.header.status, 'reviewed', 'nothing was written');
});

test('return: submitted works too, stale version conflicts', async () => {
  const w = world({ records: [review({ status: 'submitted', submittedAt: new Date() }, [row(itemA, ids.fixedA, { selfScore: 1 })])] });
  const stale = await makeReturnReview(w.deps)(manager, reviewId, { version: 5, reason: 'x' });
  assert.ok(!stale.ok);
  assert.equal(stale.error.code, 'review.version_conflict');
  const res = await makeReturnReview(w.deps)(manager, reviewId, { version: 1, reason: 'x' });
  assert.ok(res.ok);
});

// --- reviewsList ----------------------------------------------------------------------------------

test('list: status, progress and the percent by the manager\'s scores, in the department of the viewer', async () => {
  const w = world({ records: [scoredRecord()] });
  const res = await makeListReviews(w.deps)(manager, ids.period);
  assert.ok(res.ok);
  assert.deepEqual(res.value, [
    {
      reviewId,
      employeeId: ids.employee,
      displayName: 'Ada Lovelace',
      jobTitle: { id: ids.jobTitle, name: 'Developer' },
      status: 'submitted',
      returned: false,
      scored: 2,
      total: 2,
      percent: 66.2,
    },
  ]);
});

test('list: needs results.read.department; a quarter of another department is period.not_found; the employee gets 403', async () => {
  const w = world();
  const denied = await makeListReviews({ ...w.deps, checker: allow(REVIEW_SELF_WRITE) })(employee, ids.period);
  assert.ok(!denied.ok);
  assert.equal(denied.error.code, 'access.forbidden');
  const foreign = await makeListReviews(w.deps)(foreignManager, ids.period);
  assert.ok(!foreign.ok);
  assert.equal(foreign.error.code, 'period.not_found');
});
