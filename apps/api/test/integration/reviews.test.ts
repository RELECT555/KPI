import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import type { DepartmentId, JobTitleId, PeriodId, UserId } from '../../src/shared/ids/index.js';
import { addUser, as, buildWorld, startTestApp, tokenOf, withKey, type TestApp, type World } from './app.js';

// Phase 6 "done" on a real database: the review of an employee from `draft` to
// `reviewed` and back, INV-1 (a review of another department is a plain 404),
// INV-2 (`period.locked`), INV-3 on EVERY route that answers an employee, INV-5
// (versions), INV-7 (the history) and INV-8 (a metric change resets answers,
// atomically, with confirmation).
//
// Department A has fixed criteria only (scoring needs no self-assessment there),
// department B a manual one (the manager waits for the submission).
let t: TestApp;
let world: World;
let tokens: {
  managerA: string;
  managerB: string;
  employeeA: string;
  employeeA2: string;
  employeeB: string;
  employeeB2: string;
  admin: string;
};

before(async () => {
  t = await startTestApp();
  world = await buildWorld(t);
  const analystA = world.a.jobTitleIds['Аналитик'];
  const developerB = world.b.jobTitleIds['Разработчик'];
  assert.ok(analystA && developerB);
  await addUser(t, { email: 'employee2-a@example.test', role: 'employee', departmentId: world.a.id, jobTitleId: analystA });
  await addUser(t, { email: 'employee2-b@example.test', role: 'employee', departmentId: world.b.id, jobTitleId: developerB });
  tokens = {
    managerA: await tokenOf(t, world.a.manager),
    managerB: await tokenOf(t, world.b.manager),
    employeeA: await tokenOf(t, world.a.employee),
    employeeA2: await tokenOf(t, 'employee2-a@example.test'),
    employeeB: await tokenOf(t, world.b.employee),
    employeeB2: await tokenOf(t, 'employee2-b@example.test'),
    admin: await tokenOf(t, world.admin.email),
  };
});

after(async () => {
  await t?.stop();
});

type Res = Awaited<ReturnType<TestApp['app']['inject']>>;
const get = (url: string, token: string) => t.app.inject({ method: 'GET', url, headers: as(token) });
const post = (url: string, token: string, payload: unknown) =>
  t.app.inject({ method: 'POST', url, headers: withKey(token), payload: payload as object });
const patch = (url: string, token: string, payload: unknown) =>
  t.app.inject({ method: 'PATCH', url, headers: as(token), payload: payload as object });

const sameAnswer = (x: Res, y: Res) => {
  const strip = (r: Res) => ({ status: r.statusCode, body: { ...(r.json() as Record<string, unknown>), meta: {} } });
  assert.deepEqual(strip(x), strip(y));
};

interface Own {
  id: string;
  status: string;
  periodStatus: string;
  version: number;
  returnReason: string | null;
  selfComment: string;
  metrics: {
    id: string;
    criteria: {
      id: string;
      kind: 'fixed' | 'manual';
      item?: { id: string; selfScore: number | null };
      items?: { id: string; title: string | null; weightId: string | null; weight: number | null; addedBy: string; selfScore: number | null }[];
    }[];
  }[];
}
interface Manager {
  id: string;
  status: string;
  version: number;
  percent: number | null;
  managerComment: string;
  returnComment: string | null;
  metrics: {
    items: { id: string; criterionId: string; title: string; weight: number; selfScore: number | null; managerScore: number | null }[];
  }[];
}
interface Member {
  reviewId: string;
  displayName: string;
  status: string;
  returned: boolean;
  scored: number;
  total: number;
  percent: number | null;
}

const createMetric = async (token: string, title: string, jobTitleIds: string[] = []) => {
  const res = await post('/metrics', token, { title, description: '', jobTitleIds });
  assert.equal(res.statusCode, 201, res.body);
  return res.json() as { id: string };
};
const addFixed = async (token: string, metricId: string, title: string, weight: number) => {
  const res = await post(`/metrics/${metricId}/criteria`, token, { kind: 'fixed', title, weight });
  assert.equal(res.statusCode, 201, res.body);
  return res.json() as { id: string };
};
const createPeriod = async (token: string) => {
  const res = await post('/periods', token, { year: 2026, quarter: 1 });
  assert.equal(res.statusCode, 201, res.body);
  const id = (res.json() as { id: string }).id;
  // These existing scenarios exercise quarters migrated from catalog-wide behavior.
  const { eq } = await import('drizzle-orm');
  await t.db.update(t.schema.periods).set({ legacyMetricPlan: true }).where(eq(t.schema.periods.id, id));
  return id;
};
const team = async (token: string, periodId: string) => {
  const res = await get(`/periods/${periodId}/reviews`, token);
  assert.equal(res.statusCode, 200, res.body);
  return res.json() as Member[];
};
const mine = async (token: string, periodId: string) => {
  const res = await get(`/periods/${periodId}/reviews/me`, token);
  assert.equal(res.statusCode, 200, res.body);
  return res.json() as Own;
};
const asManager = async (token: string, reviewId: string) => {
  const res = await get(`/reviews/${reviewId}`, token);
  assert.equal(res.statusCode, 200, res.body);
  return res.json() as Manager;
};
const itemsOf = (m: Manager) => m.metrics.flatMap((x) => x.items);

/** INV-3 to the letter of 05-access §6: neither a key nor a value of the manager's side is anywhere in the text. */
function assertNoManagerData(res: Res, values: string[]) {
  assert.equal(res.statusCode, 200, res.body);
  for (const key of ['managerScore', 'managerComment', 'percent', 'total', 'perMetric']) {
    assert.ok(!res.body.includes(`"${key}"`), `the employee's answer carries "${key}"`);
  }
  for (const value of values) assert.ok(!res.body.includes(value), `the employee's answer carries ${value}`);
}

let periodA = '';
let metricA = '';
let criteria: string[] = [];
let reviewA = '';
let reviewA2 = '';

test('a legacy quarter opens an empty draft review for every employee, and the team list shows them', async () => {
  const metric = await createMetric(tokens.managerA, 'Delivery');
  metricA = metric.id;
  criteria = [(await addFixed(tokens.managerA, metricA, 'On time', 60)).id, (await addFixed(tokens.managerA, metricA, 'Quality', 40)).id];
  periodA = await createPeriod(tokens.managerA);

  const members = await team(tokens.managerA, periodA);
  assert.equal(members.length, 2);
  assert.deepEqual(
    members.map((m) => [m.displayName, m.status, m.returned, m.scored, m.total, m.percent]),
    [
      [world.a.employee, 'draft', false, 0, 2, null],
      ['employee2-a@example.test', 'draft', false, 0, 2, null],
    ].sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
  );
  reviewA = members.find((m) => m.displayName === world.a.employee)?.reviewId ?? '';
  reviewA2 = members.find((m) => m.displayName === 'employee2-a@example.test')?.reviewId ?? '';
  assert.ok(reviewA && reviewA2);

  const own = await mine(tokens.employeeA, periodA);
  assert.equal(own.id, reviewA);
  assert.equal(own.status, 'draft');
  assert.equal(own.periodStatus, 'active');
  assert.equal(own.version, 1);
  assert.deepEqual(
    own.metrics[0]?.criteria.map((c) => [c.id, c.kind, c.item?.selfScore]),
    criteria.map((id) => [id, 'fixed', null]),
  );

  const { eq } = await import('drizzle-orm');
  const rows = await t.db.select().from(t.schema.reviews).where(eq(t.schema.reviews.periodId, periodA));
  assert.equal(rows.length, 2);
  assert.ok(rows.every((r) => r.departmentId === world.a.id && r.status === 'draft' && r.version === 1));
});

test('self save keeps zero as a score; a stale version is 409 with currentVersion; submitting an unanswered sheet is 422 with meta.missing', async () => {
  const first = await patch(`/reviews/${reviewA}/self`, tokens.employeeA, {
    version: 1,
    selfComment: 'my words',
    items: [{ id: randomUUID(), criterionId: criteria[0], selfScore: 0 }],
  });
  assert.equal(first.statusCode, 200, first.body);
  const afterFirst = first.json() as Own;
  assert.equal(afterFirst.version, 2);
  assert.equal(afterFirst.selfComment, 'my words');
  assert.equal(afterFirst.metrics[0]?.criteria[0]?.item?.selfScore, 0, 'zero is stored, not dropped');
  assert.equal(afterFirst.metrics[0]?.criteria[1]?.item?.selfScore, null);

  const stale = await patch(`/reviews/${reviewA}/self`, tokens.employeeA, { version: 1, items: [] });
  assert.equal(stale.statusCode, 409);
  assert.equal(stale.json().code, 'review.version_conflict');
  assert.equal(stale.json().meta.currentVersion, 2);

  const early = await post(`/reviews/${reviewA}/self/submit`, tokens.employeeA, { version: 2 });
  assert.equal(early.statusCode, 422, early.body);
  assert.equal(early.json().code, 'review.self_incomplete');
  assert.deepEqual(
    (early.json().meta.missing as { criterionId: string }[]).map((m) => m.criterionId),
    [criteria[1]],
  );

  const full = await patch(`/reviews/${reviewA}/self`, tokens.employeeA, {
    version: 2,
    items: [
      { id: randomUUID(), criterionId: criteria[0], selfScore: 0 },
      { id: randomUUID(), criterionId: criteria[1], selfScore: 85 },
    ],
  });
  assert.equal(full.statusCode, 200, full.body);
  const submitted = await post(`/reviews/${reviewA}/self/submit`, tokens.employeeA, { version: (full.json() as Own).version });
  assert.equal(submitted.statusCode, 200, submitted.body);
  assert.equal((submitted.json() as Own).status, 'submitted');

  // After the submission the employee cannot edit or submit again.
  const locked = await patch(`/reviews/${reviewA}/self`, tokens.employeeA, { version: (submitted.json() as Own).version, items: [] });
  assert.equal(locked.statusCode, 409);
  assert.equal(locked.json().code, 'review.self_locked');
  assert.equal(locked.json().meta.status, 'submitted');
  const again = await post(`/reviews/${reviewA}/self/submit`, tokens.employeeA, { version: (submitted.json() as Own).version });
  assert.equal(again.json().code, 'review.self_locked');
});

test('the manager scores: zero is a score, a missing one blocks finishing (422 meta.missing), then the review is reviewed', async () => {
  const view = await asManager(tokens.managerA, reviewA);
  assert.equal(view.status, 'submitted');
  assert.equal(view.percent, null);
  const items = itemsOf(view);
  assert.deepEqual(
    items.map((i) => [i.criterionId, i.weight, i.selfScore, i.managerScore]),
    [
      [criteria[0], 60, 0, null],
      [criteria[1], 40, 85, null],
    ],
  );

  const partial = await patch(`/reviews/${reviewA}/scores`, tokens.managerA, {
    version: view.version,
    managerComment: 'secret-manager-comment',
    scores: [{ itemId: items[0]?.id, score: 73.5 }],
  });
  assert.equal(partial.statusCode, 200, partial.body);
  const scored = partial.json() as Manager;
  assert.equal(scored.status, 'submitted', 'scoring does not change the status');
  assert.equal(scored.percent, 44.1); // The unscored criterion contributes nothing; weights are not normalized.
  assert.equal(scored.managerComment, 'secret-manager-comment');

  const early = await post(`/reviews/${reviewA}/finish`, tokens.managerA, { version: scored.version });
  assert.equal(early.statusCode, 422);
  assert.equal(early.json().code, 'review.scores_incomplete');
  assert.deepEqual(early.json().meta.missing, [items[1]?.id]);

  const zero = await patch(`/reviews/${reviewA}/scores`, tokens.managerA, {
    version: scored.version,
    scores: [{ itemId: items[1]?.id, score: 0 }],
  });
  assert.equal(zero.statusCode, 200, zero.body);
  assert.equal(itemsOf(zero.json() as Manager)[1]?.managerScore, 0, 'zero is stored as a filled score');
  assert.equal((zero.json() as Manager).percent, 44.1); // (60×73.5 + 40×0) / 100

  const bad = await patch(`/reviews/${reviewA}/scores`, tokens.managerA, {
    version: (zero.json() as Manager).version,
    scores: [{ itemId: items[0]?.id, score: 100.5 }],
  });
  assert.equal(bad.statusCode, 422);
  assert.equal(bad.json().code, 'validation.invalid');
  const unknown = await patch(`/reviews/${reviewA}/scores`, tokens.managerA, {
    version: (zero.json() as Manager).version,
    scores: [{ itemId: randomUUID(), score: 5 }],
  });
  assert.equal(unknown.json().code, 'review.item_invalid');

  const finished = await post(`/reviews/${reviewA}/finish`, tokens.managerA, { version: (zero.json() as Manager).version });
  assert.equal(finished.statusCode, 200, finished.body);
  assert.equal((finished.json() as Manager).status, 'reviewed');
  const twice = await post(`/reviews/${reviewA}/finish`, tokens.managerA, { version: (finished.json() as Manager).version });
  assert.equal(twice.statusCode, 409);
  assert.equal(twice.json().code, 'review.invalid_state');

  const list = await team(tokens.managerA, periodA);
  const member = list.find((m) => m.reviewId === reviewA);
  assert.deepEqual([member?.status, member?.scored, member?.total, member?.percent], ['reviewed', 2, 2, 44.1]);
});

test("INV-3: every route that answers an employee leaves out the manager's scores, comment and percent — while the database holds them", async () => {
  const { eq } = await import('drizzle-orm');
  const stored = await t.db.select().from(t.schema.reviewItems).where(eq(t.schema.reviewItems.reviewId, reviewA));
  assert.deepEqual(stored.map((r) => Number(r.managerScore)).sort(), [0, 73.5], 'the secret really is in the database');
  const secrets = ['73.5', 'secret-manager-comment', '44.1'];

  // reviewsMine, reviewsGet — while the review is reviewed (everything is there to leak).
  assertNoManagerData(await get(`/periods/${periodA}/reviews/me`, tokens.employeeA), secrets);
  assertNoManagerData(await get(`/reviews/${reviewA}`, tokens.employeeA), secrets);

  // The manager's routes are not the employee's.
  for (const res of [
    await patch(`/reviews/${reviewA}/scores`, tokens.employeeA, { version: 1, scores: [] }),
    await post(`/reviews/${reviewA}/finish`, tokens.employeeA, { version: 1 }),
    await post(`/reviews/${reviewA}/return`, tokens.employeeA, { version: 1, reason: 'x' }),
    await get(`/periods/${periodA}/reviews`, tokens.employeeA),
  ]) {
    assert.equal(res.statusCode, 403, res.body);
    assert.equal(res.json().code, 'access.forbidden');
  }
  assert.equal((await get(`/periods/${periodA}/reviews/me`, tokens.managerA)).statusCode, 403, 'a manager has no self-assessment');
});

test("return: a reason is required, it clears the scores and the manager comment, the employee's answers stay and the reason is shown to them", async () => {
  const view = await asManager(tokens.managerA, reviewA);
  const blank = await post(`/reviews/${reviewA}/return`, tokens.managerA, { version: view.version, reason: '   ' });
  assert.equal(blank.statusCode, 422);
  assert.equal(blank.json().code, 'review.return_reason_required');

  const res = await post(`/reviews/${reviewA}/return`, tokens.managerA, { version: view.version, reason: 'redo the quality block' });
  assert.equal(res.statusCode, 200, res.body);
  const returned = res.json() as Manager;
  assert.deepEqual(
    [returned.status, returned.percent, returned.managerComment, returned.returnComment],
    ['draft', null, '', 'redo the quality block'],
  );
  assert.deepEqual(
    itemsOf(returned).map((i) => [i.selfScore, i.managerScore]),
    [
      [0, null],
      [85, null],
    ],
    'the answers stay, the scores are gone',
  );

  const own = await mine(tokens.employeeA, periodA);
  assert.equal(own.status, 'draft');
  assert.equal(own.returnReason, 'redo the quality block');
  assert.deepEqual(
    own.metrics[0]?.criteria.map((c) => c.item?.selfScore),
    [0, 85],
  );

  const again = await post(`/reviews/${reviewA}/return`, tokens.managerA, { version: returned.version, reason: 'once more' });
  assert.equal(again.statusCode, 409, 'a draft cannot be returned');
  assert.equal(again.json().code, 'review.invalid_state');
});

test('INV-3 on the writing routes: the answer of reviewsSelfSave and reviewsSelfSubmit has no manager data either, with a score in the database', async () => {
  // A fixed-only employee may be scored in draft (business logic §7): the secret exists while they edit.
  const view = await asManager(tokens.managerA, reviewA);
  const items = itemsOf(view);
  const scored = await patch(`/reviews/${reviewA}/scores`, tokens.managerA, {
    version: view.version,
    managerComment: 'second-secret',
    scores: [{ itemId: items[0]?.id, score: 91.25 }],
  });
  assert.equal(scored.statusCode, 200, scored.body);
  const secrets = ['91.25', 'second-secret'];

  const own = await mine(tokens.employeeA, periodA);
  const saved = await patch(`/reviews/${reviewA}/self`, tokens.employeeA, {
    version: own.version,
    items: [
      { id: randomUUID(), criterionId: criteria[0], selfScore: 20 },
      { id: randomUUID(), criterionId: criteria[1], selfScore: 30 },
    ],
  });
  assertNoManagerData(saved, secrets);
  const submitted = await post(`/reviews/${reviewA}/self/submit`, tokens.employeeA, { version: (saved.json() as Own).version });
  assertNoManagerData(submitted, secrets);

  // The employee's save did not touch the manager's score.
  const after = await asManager(tokens.managerA, reviewA);
  assert.equal(itemsOf(after)[0]?.managerScore, 91.25);
  assert.deepEqual(
    itemsOf(after).map((i) => i.selfScore),
    [20, 30],
  );
  assert.equal(after.managerComment, 'second-secret');
});

test('INV-1: a review of another department, of a colleague, or an unknown one are the same 404, for reads and writes', async () => {
  const unknown = randomUUID();
  const reference = await get(`/reviews/${unknown}`, tokens.managerA);
  assert.equal(reference.statusCode, 404);
  assert.equal(reference.json().code, 'review.not_found');
  sameAnswer(await get(`/reviews/${reviewA}`, tokens.managerB), reference);
  sameAnswer(await get(`/reviews/${reviewA}`, tokens.employeeA2), reference); // a colleague
  sameAnswer(await get(`/reviews/${reviewA}`, tokens.employeeB), reference);
  sameAnswer(await get(`/reviews/${reviewA}`, tokens.admin), reference); // an administrator outside a department

  for (const res of [
    await patch(`/reviews/${reviewA}/scores`, tokens.managerB, { version: 1, scores: [] }),
    await post(`/reviews/${reviewA}/finish`, tokens.managerB, { version: 1 }),
    await post(`/reviews/${reviewA}/return`, tokens.managerB, { version: 1, reason: 'x' }),
    await patch(`/reviews/${reviewA}/self`, tokens.employeeA2, { version: 1, items: [] }),
    await post(`/reviews/${reviewA}/self/submit`, tokens.employeeA2, { version: 1 }),
    await patch(`/reviews/${reviewA}/self`, tokens.employeeB, { version: 1, items: [] }),
  ]) {
    assert.equal(res.statusCode, 404, res.body);
    sameAnswer(res, reference);
  }

  // A quarter of another department, and "not opened yet".
  const foreignPeriod = await get(`/periods/${periodA}/reviews`, tokens.managerB);
  const noPeriod = await get(`/periods/${randomUUID()}/reviews`, tokens.managerB);
  assert.equal(foreignPeriod.statusCode, 404);
  assert.equal(foreignPeriod.json().code, 'period.not_found');
  sameAnswer(foreignPeriod, noPeriod);
  const notOpened = await get(`/periods/${periodA}/reviews/me`, tokens.employeeB);
  assert.equal(notOpened.statusCode, 404);
  assert.equal(notOpened.json().code, 'review.not_found');
  assert.equal((await get(`/periods/${periodA}/reviews`, tokens.admin)).statusCode, 403);
});

test('INV-5: two writes with the same version — exactly one wins, the other is 409 review.version_conflict', async () => {
  const view = await asManager(tokens.managerA, reviewA2);
  const items = itemsOf(view);
  const [x, y] = await Promise.all([
    patch(`/reviews/${reviewA2}/scores`, tokens.managerA, { version: view.version, scores: [{ itemId: items[0]?.id, score: 10 }] }),
    patch(`/reviews/${reviewA2}/scores`, tokens.managerA, { version: view.version, scores: [{ itemId: items[1]?.id, score: 20 }] }),
  ]);
  assert.deepEqual([x.statusCode, y.statusCode].sort(), [200, 409]);
  const loser = x.statusCode === 409 ? x : y;
  assert.equal(loser.json().code, 'review.version_conflict');
  assert.equal(loser.json().meta.currentVersion, view.version + 1);
});

test('INV-7: submissions, scoring, finishing and returns are in the history of the department, with no text of a comment', async () => {
  const { and, eq } = await import('drizzle-orm');
  const rows = await t.db
    .select()
    .from(t.schema.recordChanges)
    .where(and(eq(t.schema.recordChanges.recordType, 'review'), eq(t.schema.recordChanges.recordId, reviewA)));
  const kinds: string[] = rows.map((r) => r.kind);
  for (const kind of ['updated', 'submitted', 'reviewed', 'returned']) assert.ok(kinds.includes(kind), `no "${kind}" in ${kinds.join(',')}`);
  assert.ok(rows.every((r) => r.departmentId === world.a.id && r.origin === 'user'));
  const text = JSON.stringify(rows.map((r) => r.delta));
  for (const secret of ['secret-manager-comment', 'second-secret', 'my words', 'redo the quality block']) {
    assert.ok(!text.includes(secret), `the history carries "${secret}"`);
  }
});

let extraCriterion = '';

test('INV-8: a metric change that touches answers asks for confirmation, writes nothing without it, and with it resets in one transaction', async () => {
  const { and, eq, inArray } = await import('drizzle-orm');
  const reviewRow = async (id: string) => (await t.db.select().from(t.schema.reviews).where(eq(t.schema.reviews.id, id)))[0];
  const rowsOf = async (ids: string[], criterionIds: string[]) =>
    t.db
      .select()
      .from(t.schema.reviewItems)
      .where(and(inArray(t.schema.reviewItems.reviewId, ids), inArray(t.schema.reviewItems.criterionId, criterionIds)));

  // Another metric, answered by the colleague (a draft): its answer has to survive a reset of the metric of the earlier scenarios.
  const other = await createMetric(tokens.managerA, 'Other');
  const otherCriterion = (await addFixed(tokens.managerA, other.id, 'Other thing', 10)).id; // no answers yet: nothing to confirm
  const colleague = await mine(tokens.employeeA2, periodA);
  const answered = await patch(`/reviews/${reviewA2}/self`, tokens.employeeA2, {
    version: colleague.version,
    items: [{ id: randomUUID(), criterionId: otherCriterion, selfScore: 40 }],
  });
  assert.equal(answered.statusCode, 200, answered.body);

  assert.equal((await reviewRow(reviewA))?.status, 'submitted');
  const stored = await rowsOf([reviewA, reviewA2], criteria);
  assert.ok(stored.length >= 2);

  // A new criterion of the metric makes its finished reviews incomplete: it resets the metric for everyone assigned it.
  const asked = await post(`/metrics/${metricA}/criteria`, tokens.managerA, { kind: 'fixed', title: 'Extra', weight: 10 });
  assert.equal(asked.statusCode, 409, asked.body);
  assert.equal(asked.json().code, 'metric.reset_confirmation_required');
  assert.deepEqual(asked.json().meta.affected, { employees: 2, reviews: 2, items: stored.length });
  assert.equal((await reviewRow(reviewA))?.status, 'submitted', 'nothing was written without the confirmation');
  assert.equal((await rowsOf([reviewA, reviewA2], criteria)).length, stored.length);

  const versionBefore = (await reviewRow(reviewA))?.version ?? 0;
  const done = await post(`/metrics/${metricA}/criteria`, tokens.managerA, { kind: 'fixed', title: 'Extra', weight: 10, confirmReset: true });
  assert.equal(done.statusCode, 201, done.body);
  extraCriterion = (done.json() as { id: string }).id;
  const after = await reviewRow(reviewA);
  assert.equal(after?.status, 'draft');
  assert.equal(after?.submittedAt, null);
  assert.equal(after?.version, versionBefore + 1, 'the version moves, so an open form is refused');
  assert.equal((await rowsOf([reviewA, reviewA2], criteria)).length, 0, 'the answers by this metric are gone');
  const kept = await t.db.select().from(t.schema.reviewItems).where(eq(t.schema.reviewItems.criterionId, otherCriterion));
  assert.equal(kept.length, 1, 'the answers by the OTHER metric are kept');

  // The reset is in the history, once, as a reset of the metric.
  const resets = await t.db
    .select()
    .from(t.schema.recordChanges)
    .where(
      and(
        eq(t.schema.recordChanges.recordType, 'metric'),
        eq(t.schema.recordChanges.recordId, metricA),
        eq(t.schema.recordChanges.origin, 'reset'),
      ),
    );
  assert.equal(resets.length, 1);
});

test("INV-8: a job-title change resets the manager's scores of the employee in the active quarter, comments and answers stay", async () => {
  const { eq } = await import('drizzle-orm');
  const { withUnitOfWork } = await import('../../src/platform/unit-of-work/index.js');
  const { buildJobTitleChangeListener, DrizzleReviewRepository } = await import('../../src/modules/reviews/reviews-module.js');

  // A draft of a fixed-only employee may be scored: give reviewA an answer and a score (and a comment) to lose.
  const own = await mine(tokens.employeeA, periodA);
  const saved = await patch(`/reviews/${reviewA}/self`, tokens.employeeA, {
    version: own.version,
    items: [{ id: randomUUID(), criterionId: extraCriterion, selfScore: 55 }],
  });
  assert.equal(saved.statusCode, 200, saved.body);
  const view = await asManager(tokens.managerA, reviewA);
  const target = itemsOf(view).find((i) => i.criterionId === criteria[0]);
  const scored = await patch(`/reviews/${reviewA}/scores`, tokens.managerA, {
    version: view.version,
    managerComment: 'kept-comment',
    scores: [{ itemId: target?.id, score: 66 }],
  });
  assert.equal(scored.statusCode, 200, scored.body);

  const listener = buildJobTitleChangeListener({
    reviews: new DrizzleReviewRepository(),
    periods: {
      find: async () => null,
      participants: async () => [],
      current: async () => ({
        id: periodA as PeriodId,
        departmentId: world.a.id as DepartmentId,
        year: 2026,
        quarter: 1 as const,
        title: 'Q1 2026',
        startsOn: '2026-01-01',
        endsOn: '2026-03-31',
        deadlineOn: '2026-04-14',
        status: 'active' as const,
        publishedAt: null,
        version: 1,
        legacyMetricPlan: true,
      }),
    },
    clock: { now: () => new Date() },
  });
  const [user] = await t.db.select().from(t.schema.users).where(eq(t.schema.users.email, world.a.employee));
  assert.ok(user?.jobTitleId);
  const change = {
    departmentId: world.a.id as DepartmentId,
    employeeId: user.id as UserId,
    fromJobTitleId: user.jobTitleId as JobTitleId,
    toJobTitleId: user.jobTitleId as JobTitleId,
  };
  const scoredRows = async () =>
    (await t.db.select().from(t.schema.reviewItems).where(eq(t.schema.reviewItems.reviewId, reviewA))).filter((r) => r.managerScore !== null);

  const preview = await withUnitOfWork((tx) => listener.previewInTx(tx, change));
  assert.deepEqual(preview, { employees: 1, reviews: 1, items: 1 });
  assert.equal((await scoredRows()).length, 1, 'the preview wrote nothing');

  const before = await t.db.select().from(t.schema.reviews).where(eq(t.schema.reviews.id, reviewA));
  const applied = await withUnitOfWork((tx) => listener.applyInTx(tx, change));
  assert.deepEqual(applied, preview);
  const [after] = await t.db.select().from(t.schema.reviews).where(eq(t.schema.reviews.id, reviewA));
  assert.equal(after?.status, 'draft');
  assert.equal(after?.managerComment, 'kept-comment', 'comments stay');
  assert.equal(after?.version, (before[0]?.version ?? 0) + 1);
  assert.equal((await scoredRows()).length, 0);
  const rows = await t.db.select().from(t.schema.reviewItems).where(eq(t.schema.reviewItems.reviewId, reviewA));
  assert.ok(rows.some((r) => Number(r.selfScore) === 55), "the employee's answers stay");
  assert.deepEqual(await withUnitOfWork((tx) => listener.previewInTx(tx, change)), { employees: 0, reviews: 0, items: 0 });
});


// --- department B: a manual criterion --------------------------------------------------------

let periodB = '';
let reviewB = '';
let reviewB2 = '';
let manualCriterion = '';
const position = { p1: randomUUID(), p2: randomUUID(), p3: randomUUID() };
const weightIds: Record<string, string> = {};

test('manual criterion: the self-assessment is optional (the manager can score at once), weights come from the dictionary', async () => {
  const metric = await createMetric(tokens.managerB, 'Work done');
  const res = await post(`/metrics/${metric.id}/criteria`, tokens.managerB, { kind: 'manual', title: 'Pieces of work', source: 'free' });
  assert.equal(res.statusCode, 201, res.body);
  manualCriterion = (res.json() as { id: string }).id;
  periodB = await createPeriod(tokens.managerB);
  const members = await team(tokens.managerB, periodB);
  reviewB = members.find((m) => m.displayName === world.b.employee)?.reviewId ?? '';
  reviewB2 = members.find((m) => m.displayName === 'employee2-b@example.test')?.reviewId ?? '';
  assert.ok(reviewB && reviewB2);
  for (const w of (await get('/weights', tokens.managerB)).json() as { id: string; name: string }[]) weightIds[w.name] = w.id;
  assert.deepEqual(Object.keys(weightIds).sort(), ['L', 'M', 'S']);
  assert.deepEqual(
    members.map((m) => [m.scored, m.total]),
    [
      [0, 0],
      [0, 0],
    ],
    'nothing to score before positions exist',
  );

  const view = await asManager(tokens.managerB, reviewB);
  // No lock: scoring and the position list are open from the draft on.
  const early = await patch(`/reviews/${reviewB}/scores`, tokens.managerB, { version: view.version, scores: [] });
  assert.equal(early.statusCode, 200, early.body);
  const finish = await post(`/reviews/${reviewB}/finish`, tokens.managerB, { version: (early.json() as Manager).version });
  assert.equal(finish.statusCode, 422, 'draft is not the obstacle — there is nothing scored');
  assert.equal(finish.json().code, 'review.scores_incomplete');
});

test("manual criterion: shapes that can never be right are 422 review.item_invalid; a position id of another review is refused and the owner's row is untouched", async () => {
  const version = (await mine(tokens.employeeB, periodB)).version;
  const twice = await patch(`/reviews/${reviewB}/self`, tokens.employeeB, {
    version,
    items: [
      { id: position.p1, criterionId: manualCriterion, title: 'A', weightId: weightIds.S, selfScore: 1 },
      { id: position.p1, criterionId: manualCriterion, title: 'B', weightId: weightIds.S, selfScore: 1 },
    ],
  });
  assert.equal(twice.json().code, 'review.item_invalid');
  const unassigned = await patch(`/reviews/${reviewB}/self`, tokens.employeeB, {
    version,
    items: [{ id: position.p1, criterionId: randomUUID(), title: 'A' }],
  });
  assert.equal(unassigned.json().code, 'review.criterion_not_assigned');
  const project = await patch(`/reviews/${reviewB}/self`, tokens.employeeB, {
    version,
    items: [{ id: position.p1, criterionId: manualCriterion, projectId: randomUUID() }],
  });
  assert.equal(project.json().code, 'review.item_invalid', 'a free-text criterion takes no project');

  const saved = await patch(`/reviews/${reviewB}/self`, tokens.employeeB, {
    version,
    items: [
      { id: position.p1, criterionId: manualCriterion, title: 'Feature X', weightId: weightIds.M, selfScore: 80 },
      { id: position.p2, criterionId: manualCriterion, title: 'Fix Y', weightId: weightIds.S, selfScore: 100 },
    ],
  });
  assert.equal(saved.statusCode, 200, saved.body);
  assert.deepEqual(
    (saved.json() as Own).metrics[0]?.criteria[0]?.items?.map((i) => [i.id, i.title, i.weight, i.addedBy, i.selfScore]),
    [
      [position.p1, 'Feature X', 15, 'employee', 80],
      [position.p2, 'Fix Y', 10, 'employee', 100],
    ],
  );

  // A colleague cannot take over the id of a position that is not theirs.
  const stolen = await patch(`/reviews/${reviewB2}/self`, tokens.employeeB2, {
    version: (await mine(tokens.employeeB2, periodB)).version,
    items: [{ id: position.p1, criterionId: manualCriterion, title: 'Mine now?', weightId: weightIds.L, selfScore: 5 }],
  });
  assert.equal(stolen.statusCode, 422, stolen.body);
  assert.equal(stolen.json().code, 'review.item_invalid');
  assert.equal(stolen.json().meta.rule, 'id_taken');
  const { eq } = await import('drizzle-orm');
  const [owned] = await t.db.select().from(t.schema.reviewItems).where(eq(t.schema.reviewItems.id, position.p1));
  assert.deepEqual([owned?.reviewId, owned?.title], [reviewB, 'Feature X']);
});

test('manual criterion: submit, then the manager adds a position of their own and scores all three; the percent is the formula of @kpi/scoring', async () => {
  const own = await mine(tokens.employeeB, periodB);
  const submitted = await post(`/reviews/${reviewB}/self/submit`, tokens.employeeB, { version: own.version });
  assert.equal(submitted.statusCode, 200, submitted.body);

  const view = await asManager(tokens.managerB, reviewB);
  const items = itemsOf(view);
  assert.deepEqual(
    items.map((i) => [i.id, i.title, i.weight]),
    [
      [position.p1, 'Feature X', 15],
      [position.p2, 'Fix Y', 10],
    ],
  );

  const scored = await patch(`/reviews/${reviewB}/scores`, tokens.managerB, {
    version: view.version,
    positions: [{ id: position.p3, criterionId: manualCriterion, title: 'Code review', weightId: weightIds.L }],
    scores: [
      { itemId: position.p1, score: 90 },
      { itemId: position.p2, score: 70 },
      { itemId: position.p3, score: 50 },
    ],
  });
  assert.equal(scored.statusCode, 200, scored.body);
  assert.equal((scored.json() as Manager).percent, 30.5); // (15×90 + 10×70 + 20×50) / 100
  const own3 = itemsOf(scored.json() as Manager).find((i) => i.id === position.p3);
  assert.deepEqual([own3?.title, own3?.weight], ['Code review', 20]);
  // A position of the manager is not the employee's to take over: the same id from the employee is refused.
  const taken = await patch(`/reviews/${reviewB}/self`, tokens.employeeB, { version: own.version + 1, items: [{ id: position.p3, criterionId: manualCriterion, title: 'x', weightId: weightIds.S, selfScore: 1 }] });
  assert.ok(taken.statusCode >= 400, taken.body);
  const finished = await post(`/reviews/${reviewB}/finish`, tokens.managerB, { version: (scored.json() as Manager).version });
  assert.equal(finished.statusCode, 200, finished.body);

  const list = (await team(tokens.managerB, periodB)).find((m) => m.reviewId === reviewB);
  assert.deepEqual([list?.status, list?.scored, list?.total, list?.percent], ['reviewed', 3, 3, 30.5]);
  assertNoManagerData(await get(`/reviews/${reviewB}`, tokens.employeeB), []);
});

test('INV-2: once the quarter is published every write is 409 period.locked, reads still work', async () => {
  const { and, eq } = await import('drizzle-orm');
  await t.db
    .update(t.schema.periods)
    .set({ status: 'published', publishedAt: new Date() })
    .where(and(eq(t.schema.periods.departmentId, world.b.id), eq(t.schema.periods.status, 'active')));

  const view = await asManager(tokens.managerB, reviewB);
  const writes: Res[] = [
    await patch(`/reviews/${reviewB}/self`, tokens.employeeB, { version: view.version, items: [] }),
    await post(`/reviews/${reviewB}/self/submit`, tokens.employeeB, { version: view.version }),
    await patch(`/reviews/${reviewB}/scores`, tokens.managerB, { version: view.version, scores: [] }),
    await post(`/reviews/${reviewB}/finish`, tokens.managerB, { version: view.version }),
    await post(`/reviews/${reviewB}/return`, tokens.managerB, { version: view.version, reason: 'too late' }),
    // A review of the same quarter that was still a draft.
    await patch(`/reviews/${reviewB2}/self`, tokens.employeeB2, { version: 1, items: [] }),
  ];
  for (const res of writes) {
    assert.equal(res.statusCode, 409, res.body);
    assert.equal(res.json().code, 'period.locked');
  }
  assert.equal((await get(`/reviews/${reviewB}`, tokens.managerB)).statusCode, 200);
  assert.equal((await get(`/periods/${periodB}/reviews`, tokens.managerB)).statusCode, 200);
  const own = await get(`/periods/${periodB}/reviews/me`, tokens.employeeB);
  assert.equal(own.statusCode, 200);
  assert.equal((own.json() as Own).periodStatus, 'published');
  const [row] = await t.db.select().from(t.schema.reviews).where(eq(t.schema.reviews.id, reviewB));
  assert.equal(row?.status, 'reviewed', 'nothing was written');
});

test('the database itself: one review per employee and quarter, a score outside 0–100 is refused', async () => {
  const { eq } = await import('drizzle-orm');
  const [existing] = await t.db.select().from(t.schema.reviews).where(eq(t.schema.reviews.id, reviewA));
  assert.ok(existing);
  const failsWith = (pattern: RegExp) => (e: unknown) => {
    const cause = (e as { cause?: { message?: string } }).cause;
    return pattern.test(cause?.message ?? String(e));
  };
  await assert.rejects(
    t.db.insert(t.schema.reviews).values({ periodId: existing.periodId, employeeId: existing.employeeId, departmentId: existing.departmentId }),
    failsWith(/reviews_period_employee_uq/),
  );
  await assert.rejects(
    t.db.insert(t.schema.reviewItems).values({ reviewId: reviewA, criterionId: criteria[0] ?? '', criterionKind: 'fixed', managerScore: '101' }),
    failsWith(/review_items_manager_score_check/),
  );
});
