import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { scoreReview } from '@kpi/scoring';
import { addUser, as, buildWorld, startTestApp, tokenOf, withKey, type TestApp, type World } from './app.js';

// Phase 7 "done" on a real database: readiness (the first reason by order), an atomic
// publication with its snapshot, results read from the snapshot, the CSV, and
//   INV-1  another department's quarter is the same 404 as an unknown one, on every route;
//   INV-2  after publication every write is `period.locked`, and the snapshot cannot change
//          (the trigger), nor can later edits of metrics or titles move a published result;
//   INV-3  an employee gets no score, comment or percent before publication, on every route that
//          answers an employee, while the database holds them;
//   INV-6  the same key replays, another key is `period.already_published`;
//   INV-7  the publication is in the history.
//
// Department A has fixed criteria only (60 + 40): the manager scores without a
// self-assessment. Department B is the victim of the atomicity test.
let t: TestApp;
let world: World;
let tokens: { managerA: string; managerB: string; employeeA: string; employeeA2: string; employeeB: string; admin: string };

const FORMULA_NAME = '=SUM(1+1)';
const SECRETS = { commentA: 'secret-comment-ann', commentA2: 'secret-comment-bob' };

before(async () => {
  t = await startTestApp();
  world = await buildWorld(t);
  const analyst = world.a.jobTitleIds['Аналитик'];
  assert.ok(analyst);
  // The second employee's name is a spreadsheet formula: the CSV must defuse it.
  await addUser(t, { email: 'employee2-a@example.test', displayName: FORMULA_NAME, role: 'employee', departmentId: world.a.id, jobTitleId: analyst });
  tokens = {
    managerA: await tokenOf(t, world.a.manager),
    managerB: await tokenOf(t, world.b.manager),
    employeeA: await tokenOf(t, world.a.employee),
    employeeA2: await tokenOf(t, 'employee2-a@example.test'),
    employeeB: await tokenOf(t, world.b.employee),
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
const put = (url: string, token: string, payload: unknown) =>
  t.app.inject({ method: 'PUT', url, headers: as(token), payload: payload as object });
const del = (url: string, token: string) => t.app.inject({ method: 'DELETE', url, headers: as(token) });

const sameAnswer = (x: Res, y: Res) => {
  const strip = (r: Res) => ({ status: r.statusCode, body: { ...(r.json() as Record<string, unknown>), meta: {} } });
  assert.deepEqual(strip(x), strip(y));
};

interface Manager {
  version: number;
  metrics: { items: { id: string; criterionId: string }[] }[];
}
interface Member {
  reviewId: string;
  displayName: string;
  status: string;
}
interface TeamResult {
  periodId: string;
  status: string;
  formulaVersion: string;
  publishedAt: string | null;
  members: { reviewId: string; employeeId: string; displayName: string; jobTitle: { id: string; name: string }; status: string; percent: number | null }[];
}
interface Published {
  published: true;
  periodId: string;
  total: number;
  formulaVersion: string;
  perMetric: { metricId: string; title: string; score: number; weightPercent: number; contribution: number }[];
  items: { criterionId: string; criterionTitle: string; weight: number; selfScore: number | null; managerScore: number }[];
  selfComment: string;
  managerComment: string;
  publishedAt: string;
}
interface PeriodBody {
  id: string;
  status: string;
  version: number;
  publishedAt: string | null;
}

const createMetric = async (token: string, title: string) => {
  const res = await post('/metrics', token, { title, description: '', jobTitleIds: [] });
  assert.equal(res.statusCode, 201, res.body);
  return res.json() as { id: string; version: number };
};
const addFixed = async (token: string, metricId: string, title: string, weight: number) => {
  const res = await post(`/metrics/${metricId}/criteria`, token, { kind: 'fixed', title, weight });
  assert.equal(res.statusCode, 201, res.body);
  return res.json() as { id: string; version: number };
};
const createPeriod = async (token: string, year = 2026, quarter = 1) => {
  const res = await post('/periods', token, { year, quarter });
  assert.equal(res.statusCode, 201, res.body);
  const period = res.json() as PeriodBody;
  // Existing publication scenarios cover migrated catalog-wide quarters.
  const { eq } = await import('drizzle-orm');
  await t.db.update(t.schema.periods).set({ legacyMetricPlan: true }).where(eq(t.schema.periods.id, period.id));
  return period;
};
const periodOf = async (token: string, id: string) => (await get(`/periods/${id}`, token)).json() as PeriodBody;
const team = async (token: string, periodId: string) => (await get(`/periods/${periodId}/reviews`, token)).json() as Member[];
const manager = async (token: string, reviewId: string) => (await get(`/reviews/${reviewId}`, token)).json() as Manager;
const itemsOf = (m: Manager) => m.metrics.flatMap((x) => x.items);

/** Scores every item of the review (in order) and, when asked, finishes it. */
async function score(token: string, reviewId: string, scores: number[], comment: string, finish: boolean) {
  const view = await manager(token, reviewId);
  const items = itemsOf(view);
  const saved = await patch(`/reviews/${reviewId}/scores`, token, {
    version: view.version,
    managerComment: comment,
    scores: items.map((item, i) => ({ itemId: item.id, score: scores[i] })),
  });
  assert.equal(saved.statusCode, 200, saved.body);
  if (!finish) return;
  const finished = await post(`/reviews/${reviewId}/finish`, token, { version: (saved.json() as Manager).version });
  assert.equal(finished.statusCode, 200, finished.body);
}

const resultsMe = (token: string, periodId: string) => get(`/periods/${periodId}/results/me`, token);

/** INV-3 to the letter of 05-access §6: neither a key nor a value of the manager's side is anywhere in the text. */
function assertNoManagerData(res: Res, values: string[]) {
  assert.equal(res.statusCode, 200, res.body);
  for (const key of ['managerScore', 'managerComment', 'percent', 'total', 'perMetric', 'items', 'formulaVersion']) {
    assert.ok(!res.body.includes(`"${key}"`), `the employee's answer carries "${key}"`);
  }
  for (const value of values) assert.ok(!res.body.includes(value), `the employee's answer carries ${value}`);
}

let periodA = '';
let metricA = '';
let criteriaA: { id: string; version: number }[] = [];
let reviewA = '';
let reviewA2 = '';

test('readiness is a plain answer that walks the reasons in order: no metrics, then reviews not reviewed; the sum of weights is never asked', async () => {
  periodA = (await createPeriod(tokens.managerA)).id;
  const readiness = async () => {
    const res = await get(`/periods/${periodA}/readiness`, tokens.managerA);
    assert.equal(res.statusCode, 200, res.body);
    return res.json() as { ready: boolean; reason?: string; action?: string; employeeId?: string; employeeName?: string };
  };

  assert.deepEqual(await readiness(), { ready: false, reason: 'no_metrics', action: 'metrics' });

  metricA = (await createMetric(tokens.managerA, 'Delivery')).id;
  criteriaA = [await addFixed(tokens.managerA, metricA, 'On time', 60)];
  const first = await readiness();
  assert.deepEqual([first.ready, first.reason, first.action], [false, 'review_not_reviewed', 'review'], '60% in total is not a reason');

  criteriaA.push(await addFixed(tokens.managerA, metricA, 'Quality', 40));
  const next = await readiness();
  assert.deepEqual([next.ready, next.reason, next.action], [false, 'review_not_reviewed', 'review']);
  assert.ok(next.employeeId && next.employeeName, 'it names the employee to go to');

  const members = await team(tokens.managerA, periodA);
  reviewA = members.find((m) => m.displayName === world.a.employee)?.reviewId ?? '';
  reviewA2 = members.find((m) => m.displayName === FORMULA_NAME)?.reviewId ?? '';
  assert.ok(reviewA && reviewA2);
});

test('publish while not ready is 409 period.not_ready with the reason in meta, and NOTHING is written: the quarter stays active, no snapshot, no history', async () => {
  const { and, eq } = await import('drizzle-orm');
  const period = await periodOf(tokens.managerA, periodA);
  const res = await post(`/periods/${periodA}/publish`, tokens.managerA, { version: period.version });
  assert.equal(res.statusCode, 409, res.body);
  assert.equal(res.json().code, 'period.not_ready');
  assert.equal(res.json().meta.reason, 'review_not_reviewed');
  assert.equal(res.json().meta.action, 'review');

  const [row] = await t.db.select().from(t.schema.periods).where(eq(t.schema.periods.id, periodA));
  assert.deepEqual([row?.status, row?.publishedAt, row?.version], ['active', null, period.version], 'the status flip was rolled back');
  const snapshots = await t.db.select().from(t.schema.publicationSnapshots).where(eq(t.schema.publicationSnapshots.periodId, periodA));
  assert.equal(snapshots.length, 0);
  const history = await t.db
    .select()
    .from(t.schema.recordChanges)
    .where(and(eq(t.schema.recordChanges.recordType, 'period'), eq(t.schema.recordChanges.recordId, periodA), eq(t.schema.recordChanges.kind, 'published')));
  assert.equal(history.length, 0);
});

test('INV-3: before publication resultsMe is exactly { published: false, reviewStatus } for a draft, a submitted and a reviewed review — with the scores in the database', async () => {
  const { eq } = await import('drizzle-orm');
  // A fixed-only employee may be scored in `draft`: the secret exists while the review is still the employee's.
  await score(tokens.managerA, reviewA, [80, 100], SECRETS.commentA, false);
  const stored = await t.db.select().from(t.schema.reviewItems).where(eq(t.schema.reviewItems.reviewId, reviewA));
  assert.deepEqual(stored.map((r) => Number(r.managerScore)).sort((a, b) => a - b), [80, 100], 'the secret really is in the database');
  const secrets = ['80', '100', '88', SECRETS.commentA];

  const draft = await resultsMe(tokens.employeeA, periodA);
  assertNoManagerData(draft, secrets);
  assert.deepEqual(draft.json(), { published: false, reviewStatus: 'draft' });

  const own = await get(`/periods/${periodA}/reviews/me`, tokens.employeeA);
  const submitted = await patch(`/reviews/${reviewA}/self`, tokens.employeeA, {
    version: (own.json() as { version: number }).version,
    items: [
      { id: randomUUID(), criterionId: criteriaA[0]?.id, selfScore: 70 },
      { id: randomUUID(), criterionId: criteriaA[1]?.id, selfScore: 75 },
    ],
  });
  assert.equal(submitted.statusCode, 200, submitted.body);
  const sent = await post(`/reviews/${reviewA}/self/submit`, tokens.employeeA, { version: (submitted.json() as { version: number }).version });
  assert.equal(sent.statusCode, 200, sent.body);
  assert.deepEqual((await resultsMe(tokens.employeeA, periodA)).json(), { published: false, reviewStatus: 'submitted' });

  const view = await manager(tokens.managerA, reviewA);
  assert.equal((await post(`/reviews/${reviewA}/finish`, tokens.managerA, { version: view.version })).statusCode, 200);
  const reviewed = await resultsMe(tokens.employeeA, periodA);
  assertNoManagerData(reviewed, secrets);
  assert.deepEqual(reviewed.json(), { published: false, reviewStatus: 'reviewed' });
});

test('INV-3: the manager-only routes are refused to an employee with nothing of the results in the body', async () => {
  const period = await periodOf(tokens.managerA, periodA);
  for (const res of [
    await get(`/periods/${periodA}/results`, tokens.employeeA),
    await get(`/periods/${periodA}/results.csv`, tokens.employeeA),
    await get(`/periods/${periodA}/readiness`, tokens.employeeA),
    await post(`/periods/${periodA}/publish`, tokens.employeeA, { version: period.version }),
  ]) {
    assert.equal(res.statusCode, 403, res.body);
    assert.equal(res.json().code, 'access.forbidden');
    assertNoLeak(res);
  }
  assert.equal((await resultsMe(tokens.managerA, periodA)).statusCode, 403, 'a manager has no result of their own');

  function assertNoLeak(res: Res) {
    for (const value of [SECRETS.commentA, '"percent"', '"total"', '"managerScore"']) assert.ok(!res.body.includes(value), `the refusal carries ${value}`);
  }
});

test('resultsTeam and resultsExport of an ACTIVE quarter are worked out live (percent by the formula of @kpi/scoring), nothing is stored', async () => {
  const { eq } = await import('drizzle-orm');
  const res = await get(`/periods/${periodA}/results`, tokens.managerA);
  assert.equal(res.statusCode, 200, res.body);
  const body = res.json() as TeamResult;
  assert.deepEqual([body.status, body.formulaVersion, body.publishedAt], ['active', 'weighted-v2', null]);
  const byName = new Map(body.members.map((m) => [m.displayName, m]));
  assert.deepEqual(
    [byName.get(world.a.employee)?.status, byName.get(world.a.employee)?.percent],
    ['reviewed', scoreReview([{ weight: 60, score: 80 }, { weight: 40, score: 100 }])],
  );
  assert.deepEqual([byName.get(FORMULA_NAME)?.status, byName.get(FORMULA_NAME)?.percent], ['draft', null], 'nothing scored yet: no percent');

  const csv = await get(`/periods/${periodA}/results.csv`, tokens.managerA);
  assert.equal(csv.statusCode, 200, csv.body);
  assert.equal(csv.headers['content-type'], 'text/csv; charset=utf-8');
  assert.match(String(csv.headers['content-disposition']), /^attachment; filename="results-2026-q1\.csv"$/);
  assert.ok(csv.body.startsWith('﻿employee,job_title,status,percent\r\n'));
  const lines = csv.body.slice(1).split('\r\n');
  assert.ok(lines.includes(`${world.a.employee},Разработчик,reviewed,88`), lines.join(' | '));
  assert.ok(lines.includes("'=SUM(1+1),Аналитик,draft,"), 'a name that is a formula is defused and an unscored percent is empty');
  assert.ok(!lines.some((line) => line.startsWith('=')), 'no line of the file starts with a formula');

  const snapshots = await t.db.select().from(t.schema.publicationSnapshots).where(eq(t.schema.publicationSnapshots.periodId, periodA));
  assert.equal(snapshots.length, 0, 'reading an active quarter writes nothing');
});

test('publish needs an Idempotency-Key (422) and the current version (409 period.version_conflict with currentVersion)', async () => {
  await score(tokens.managerA, reviewA2, [73.5, 0], SECRETS.commentA2, true);
  assert.deepEqual((await get(`/periods/${periodA}/readiness`, tokens.managerA)).json(), { ready: true });

  const period = await periodOf(tokens.managerA, periodA);
  const noKey = await t.app.inject({ method: 'POST', url: `/periods/${periodA}/publish`, headers: as(tokens.managerA), payload: { version: period.version } });
  assert.equal(noKey.statusCode, 422);
  assert.equal(noKey.json().code, 'validation.invalid');
  const stale = await post(`/periods/${periodA}/publish`, tokens.managerA, { version: period.version + 40 });
  assert.equal(stale.statusCode, 409);
  assert.equal(stale.json().code, 'period.version_conflict');
  assert.equal(stale.json().meta.currentVersion, period.version);
  assert.equal((await periodOf(tokens.managerA, periodA)).status, 'active');
});

let published: PeriodBody;
let expectedA = 0;

test('publication is atomic and serial: a score edit racing two publishes either lands in the snapshot or is period.locked; exactly one publish wins', async () => {
  const period = await periodOf(tokens.managerA, periodA);
  const view = await manager(tokens.managerA, reviewA);
  const second = itemsOf(view)[1];
  const key = randomUUID();
  const [edit, first, other] = await Promise.all([
    patch(`/reviews/${reviewA}/scores`, tokens.managerA, { version: view.version, scores: [{ itemId: second?.id, score: 50 }] }),
    post(`/periods/${periodA}/publish`, tokens.managerA, { version: period.version }, key),
    post(`/periods/${periodA}/publish`, tokens.managerA, { version: period.version }),
  ]);

  const outcomes = [first, other].map((r) => r.statusCode).sort();
  assert.deepEqual(outcomes, [200, 409], `${first.body} ${other.body}`);
  const loser = first.statusCode === 409 ? first : other;
  assert.ok(['period.already_published', 'period.version_conflict'].includes(loser.json().code), loser.body);
  const winner = first.statusCode === 200 ? first : other;
  published = winner.json() as PeriodBody;
  assert.equal(published.status, 'published');
  assert.ok(published.publishedAt);

  // The edit and the publication take turns: whichever came first, the snapshot is of the final state.
  assert.ok([200, 409].includes(edit.statusCode), edit.body);
  if (edit.statusCode === 409) assert.equal(edit.json().code, 'period.locked');
  expectedA = edit.statusCode === 200 ? scoreReview([{ weight: 60, score: 80 }, { weight: 40, score: 50 }]) ?? -1 : 88;
  const mine = (await resultsMe(tokens.employeeA, periodA)).json() as Published;
  assert.equal(mine.total, expectedA);
  assert.equal(mine.managerComment, SECRETS.commentA);

  // INV-6: the same key and body replays the publication (200, the same quarter); another key is `already_published`.
  const replay = await post(`/periods/${periodA}/publish`, tokens.managerA, { version: period.version }, key);
  if (first.statusCode === 200) {
    assert.equal(replay.statusCode, 200, replay.body);
    assert.deepEqual(replay.json(), first.json());
  }
  const again = await post(`/periods/${periodA}/publish`, tokens.managerA, { version: period.version + 1 });
  assert.equal(again.statusCode, 409);
  assert.equal(again.json().code, 'period.already_published');
});

test('the snapshot is in the database — a row of the quarter and one per employee — and the publication is in the history (INV-7)', async () => {
  const { and, eq } = await import('drizzle-orm');
  const rows = await t.db.select().from(t.schema.publicationSnapshots).where(eq(t.schema.publicationSnapshots.periodId, periodA));
  assert.equal(rows.length, 3);
  assert.ok(rows.every((r) => r.departmentId === world.a.id && r.formulaVersion === 'weighted-v2'));
  assert.equal(rows.filter((r) => r.employeeId === null).length, 1);
  const quarter = rows.find((r) => r.employeeId === null)?.payload as { period: { title: string }; participants: { name: string }[]; metrics: { title: string }[] };
  assert.equal(quarter.period.title, 'Q1 2026');
  assert.deepEqual(quarter.metrics.map((m) => m.title), ['Delivery']);
  assert.equal(quarter.participants.length, 2);

  const [period] = await t.db.select().from(t.schema.periods).where(eq(t.schema.periods.id, periodA));
  assert.equal(period?.status, 'published');
  assert.ok(period?.publishedBy);
  assert.equal(rows[0]?.createdBy, period?.publishedBy);

  const history = await t.db
    .select()
    .from(t.schema.recordChanges)
    .where(and(eq(t.schema.recordChanges.recordType, 'period'), eq(t.schema.recordChanges.recordId, periodA), eq(t.schema.recordChanges.kind, 'published')));
  assert.equal(history.length, 1);
  assert.deepEqual([history[0]?.departmentId, history[0]?.origin], [world.a.id, 'user']);
  assert.ok(!JSON.stringify(history[0]?.delta).includes(SECRETS.commentA));
});

test('INV-2 in the database: a snapshot row cannot be updated or deleted, and the quarter row is unique', async () => {
  const { eq, sql } = await import('drizzle-orm');
  const failsWith = (pattern: RegExp) => (e: unknown) => {
    const cause = (e as { cause?: { message?: string } }).cause;
    return pattern.test(cause?.message ?? String(e));
  };
  await assert.rejects(t.db.update(t.schema.publicationSnapshots).set({ formulaVersion: 'other' }).where(eq(t.schema.publicationSnapshots.periodId, periodA)), failsWith(/append-only/));
  await assert.rejects(t.db.delete(t.schema.publicationSnapshots).where(eq(t.schema.publicationSnapshots.periodId, periodA)), failsWith(/append-only/));
  await assert.rejects(t.db.execute(sql`delete from publication_snapshots`), failsWith(/append-only/));
  await assert.rejects(
    t.db.insert(t.schema.publicationSnapshots).values({ periodId: periodA, departmentId: world.a.id, formulaVersion: 'x', payload: {} }),
    failsWith(/publication_snapshots_period_employee_uq/),
  );
});

let publishedBody = '';
let teamBody = '';
let csvBody = '';

test('after publication: the employee sees their own frozen result (percent, breakdown, items, comments); the team table and the CSV come from the snapshot', async () => {
  const res = await resultsMe(tokens.employeeA, periodA);
  assert.equal(res.statusCode, 200, res.body);
  publishedBody = res.body;
  const mine = res.json() as Published;
  assert.equal(mine.published, true);
  assert.equal(mine.periodId, periodA);
  assert.equal(mine.total, expectedA);
  assert.equal(mine.formulaVersion, 'weighted-v2');
  assert.equal(mine.publishedAt, published.publishedAt);
  assert.deepEqual(mine.perMetric.map((m) => [m.title, m.weightPercent, m.score, m.contribution]), [['Delivery', 100, expectedA, expectedA]]);
  assert.deepEqual(mine.items.map((i) => [i.criterionTitle, i.weight, i.selfScore, i.managerScore === 80 || i.managerScore === 100 || i.managerScore === 50]), [
    ['On time', 60, 70, true],
    ['Quality', 40, 75, true],
  ]);
  assert.equal(mine.selfComment, '');
  assert.equal(mine.managerComment, SECRETS.commentA);

  // Not a colleague's: the other employee's text carries nothing of the first one's, and the reverse.
  const other = await resultsMe(tokens.employeeA2, periodA);
  assert.equal(other.statusCode, 200, other.body);
  const theirs = other.json() as Published;
  assert.equal(theirs.total, 44.1); // (60×73.5 + 40×0) / 100
  assert.equal(theirs.managerComment, SECRETS.commentA2);
  assert.ok(!other.body.includes(SECRETS.commentA) && !res.body.includes(SECRETS.commentA2));
  assert.ok(!res.body.includes('44.1'));

  const teamRes = await get(`/periods/${periodA}/results`, tokens.managerA);
  assert.equal(teamRes.statusCode, 200, teamRes.body);
  teamBody = teamRes.body;
  const table = teamRes.json() as TeamResult;
  assert.deepEqual([table.status, table.formulaVersion, table.publishedAt], ['published', 'weighted-v2', published.publishedAt]);
  assert.deepEqual(
    table.members.map((m) => [m.displayName, m.jobTitle.name, m.status, m.percent]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
    [
      [world.a.employee, 'Разработчик', 'reviewed', expectedA],
      [FORMULA_NAME, 'Аналитик', 'reviewed', 44.1],
    ].sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
  );

  const csv = await get(`/periods/${periodA}/results.csv`, tokens.managerA);
  assert.equal(csv.statusCode, 200);
  csvBody = csv.body;
  const lines = csv.body.slice(1).split('\r\n');
  assert.ok(lines.includes(`${world.a.employee},Разработчик,reviewed,${expectedA}`));
  assert.ok(lines.includes("'=SUM(1+1),Аналитик,reviewed,44.1"));

  // Still the manager's alone.
  for (const refused of [await get(`/periods/${periodA}/results`, tokens.employeeA), await get(`/periods/${periodA}/results.csv`, tokens.employeeA)]) {
    assert.equal(refused.statusCode, 403);
  }
});

test('INV-2: once published, EVERY writing route into the quarter, its metrics, criteria, reviews and scale is 409 period.locked (publish itself: already_published)', async () => {
  const period = await periodOf(tokens.managerA, periodA);
  const view = await manager(tokens.managerA, reviewA);
  const metric = (await get(`/metrics/${metricA}`, tokens.managerA)).json() as { version: number };
  const criterion = (await get(`/metrics/${metricA}`, tokens.managerA)).json() as { criteria: { id: string; version: number }[] };
  const c = criterion.criteria[0];
  assert.ok(c);
  const scale = (await get('/weight-scale', tokens.managerA)).json() as { s: number; m: number; l: number; version: number };

  const locked: [string, Res][] = [
    ['metricsCreate', await post('/metrics', tokens.managerA, { title: 'Late', description: '', jobTitleIds: [] })],
    ['metricsUpdate', await patch(`/metrics/${metricA}`, tokens.managerA, { version: metric.version, title: 'Late' })],
    ['metricsDelete', await del(`/metrics/${metricA}?version=${metric.version}`, tokens.managerA)],
    ['criteriaCreate', await post(`/metrics/${metricA}/criteria`, tokens.managerA, { kind: 'fixed', title: 'Late', weight: 10 })],
    ['criteriaUpdate', await patch(`/criteria/${c.id}`, tokens.managerA, { version: c.version, title: 'Late' })],
    ['criteriaDelete', await del(`/criteria/${c.id}?version=${c.version}`, tokens.managerA)],
    ['criteriaReorder', await post(`/metrics/${metricA}/criteria/reorder`, tokens.managerA, { ids: criterion.criteria.map((x) => x.id), version: metric.version })],
    ['weightScaleSet', await put('/weight-scale', tokens.managerA, { s: scale.s, m: scale.m, l: scale.l, version: scale.version })],
    ['reviewsSelfSave', await patch(`/reviews/${reviewA}/self`, tokens.employeeA, { version: view.version, items: [] })],
    ['reviewsSelfSubmit', await post(`/reviews/${reviewA}/self/submit`, tokens.employeeA, { version: view.version })],
    ['reviewsScoresSave', await patch(`/reviews/${reviewA}/scores`, tokens.managerA, { version: view.version, scores: [] })],
    ['reviewsFinish', await post(`/reviews/${reviewA}/finish`, tokens.managerA, { version: view.version })],
    ['reviewsReturn', await post(`/reviews/${reviewA}/return`, tokens.managerA, { version: view.version, reason: 'too late' })],
  ];
  const problems = locked.flatMap(([name, res]) => (res.statusCode === 409 && res.json().code === 'period.locked' ? [] : [`${name}: ${res.statusCode} ${res.body}`]));
  assert.deepEqual(problems, []);

  const republish = await post(`/periods/${periodA}/publish`, tokens.managerA, { version: period.version });
  assert.equal(republish.statusCode, 409);
  assert.equal(republish.json().code, 'period.already_published');

  // Reads are open, and a published quarter is "ready" (nothing is left to check).
  assert.equal((await get(`/reviews/${reviewA}`, tokens.managerA)).statusCode, 200);
  assert.equal((await get(`/periods/${periodA}/reviews`, tokens.managerA)).statusCode, 200);
  assert.deepEqual((await get(`/periods/${periodA}/readiness`, tokens.managerA)).json(), { ready: true });
  const [row] = await t.db.select().from(t.schema.reviews).where((await import('drizzle-orm')).eq(t.schema.reviews.id, reviewA));
  assert.equal(row?.status, 'reviewed', 'nothing was written');
});

test('INV-1: another department sees the quarter as an unknown one — the same 404 on every route that reads or writes it; an administrator outside a department is refused', async () => {
  const unknown = randomUUID();
  const period = await periodOf(tokens.managerA, periodA);
  const routes: [string, (token: string, id: string) => Promise<Res>, string][] = [
    ['periodsReadiness', (token, id) => get(`/periods/${id}/readiness`, token), tokens.managerB],
    ['periodsPublish', (token, id) => post(`/periods/${id}/publish`, token, { version: period.version }), tokens.managerB],
    ['resultsTeam', (token, id) => get(`/periods/${id}/results`, token), tokens.managerB],
    ['resultsExport', (token, id) => get(`/periods/${id}/results.csv`, token), tokens.managerB],
  ];
  for (const [name, call, foreign] of routes) {
    const reference = await call(foreign, unknown);
    assert.equal(reference.statusCode, 404, `${name}: ${reference.body}`);
    assert.equal(reference.json().code, 'period.not_found');
    sameAnswer(await call(foreign, periodA), reference);
    assert.equal((await call(tokens.admin, periodA)).statusCode, 403, `${name} for an administrator outside a department`);
  }

  // `resultsMe`: a foreign quarter, an unknown one and one the viewer takes no part in are one answer.
  const reference = await resultsMe(tokens.employeeB, unknown);
  assert.equal(reference.statusCode, 404);
  assert.equal(reference.json().code, 'results.not_found');
  sameAnswer(await resultsMe(tokens.employeeB, periodA), reference);
  const late = await addUser(t, { email: 'late-a@example.test', role: 'employee', departmentId: world.a.id, jobTitleId: world.a.jobTitleIds['Разработчик'] ?? null });
  assert.ok(late);
  sameAnswer(await resultsMe(await tokenOf(t, 'late-a@example.test'), periodA), reference); // joined after the quarter was made
  assert.equal((await resultsMe(tokens.admin, periodA)).statusCode, 403);
});

test('a published result cannot be moved by later edits of metrics, criteria, job titles or names: the next quarter unlocks the settings and the old answers stay byte for byte', async () => {
  const nextQuarter = await createPeriod(tokens.managerA, 2026, 2);
  assert.equal(nextQuarter.status, 'active');

  // Settings are writable again: change everything the result was made of.
  const metric = (await get(`/metrics/${metricA}`, tokens.managerA)).json() as { version: number; criteria: { id: string; version: number }[] };
  const [first, second] = metric.criteria;
  assert.ok(first && second);
  const renamedMetric = await patch(`/metrics/${metricA}`, tokens.managerA, { version: metric.version, title: 'Renamed after publication' });
  assert.equal(renamedMetric.statusCode, 200, renamedMetric.body);
  const reweighted = await patch(`/criteria/${first.id}`, tokens.managerA, { version: first.version, title: 'Renamed', weight: 5, confirmReset: true });
  assert.equal(reweighted.statusCode, 200, reweighted.body);
  const removed = await del(`/criteria/${second.id}?version=${second.version}&confirmReset=true`, tokens.managerA);
  assert.equal(removed.statusCode, 204, removed.body);
  const developer = world.a.jobTitleIds['Разработчик'];
  const analyst = world.a.jobTitleIds['Аналитик'];
  assert.ok(developer && analyst);
  await t.db.update(t.schema.jobTitles).set({ name: 'Renamed title' }).where((await import('drizzle-orm')).eq(t.schema.jobTitles.id, developer));
  const { eq } = await import('drizzle-orm');
  const [annUser] = await t.db.select().from(t.schema.users).where(eq(t.schema.users.email, world.a.employee));
  const moved = await put(`/users/${annUser?.id}/job-title?confirmReset=true`, tokens.managerA, { jobTitleId: analyst, version: annUser?.version });
  assert.equal(moved.statusCode, 200, moved.body);
  await t.db.update(t.schema.users).set({ displayName: 'Renamed person' }).where(eq(t.schema.users.id, annUser?.id ?? ''));

  // The old quarter reads exactly as before (published_at and all).
  assert.equal((await resultsMe(tokens.employeeA, periodA)).body, publishedBody);
  assert.equal((await get(`/periods/${periodA}/results`, tokens.managerA)).body, teamBody);
  assert.equal((await get(`/periods/${periodA}/results.csv`, tokens.managerA)).body, csvBody);
  const mine = JSON.parse(publishedBody) as Published;
  assert.deepEqual(mine.perMetric.map((m) => m.title), ['Delivery'], 'the metric keeps the name it had');
  assert.deepEqual(mine.items.map((i) => [i.criterionTitle, i.weight]), [['On time', 60], ['Quality', 40]]);

  // The new quarter is a clean start and has no result yet.
  const fresh = await resultsMe(tokens.employeeA, nextQuarter.id);
  assert.deepEqual(fresh.json(), { published: false, reviewStatus: 'draft' });
});

test('the formula version is kept with the snapshot: the percent is reproducible from the stored rows alone, with @kpi/scoring', async () => {
  const { eq, isNotNull, and } = await import('drizzle-orm');
  const rows = await t.db
    .select()
    .from(t.schema.publicationSnapshots)
    .where(and(eq(t.schema.publicationSnapshots.periodId, periodA), isNotNull(t.schema.publicationSnapshots.employeeId)));
  assert.equal(rows.length, 2);
  for (const row of rows) {
    const payload = row.payload as { total: number; items: { weight: number; managerScore: number }[] };
    assert.equal(row.formulaVersion, 'weighted-v2');
    assert.equal(payload.total, scoreReview(payload.items.map((i) => ({ weight: i.weight, score: i.managerScore }))));
  }
});

test('atomicity: a failure while writing the snapshot rolls back the status flip and the history row — the quarter is still active and can be published again', async () => {
  const { and, eq } = await import('drizzle-orm');
  const metric = await createMetric(tokens.managerB, 'Delivery B');
  const only = await addFixed(tokens.managerB, metric.id, 'Everything', 100);
  assert.ok(only.id);
  const period = await createPeriod(tokens.managerB);
  const members = await team(tokens.managerB, period.id);
  assert.equal(members.length, 1); // the employee of buildWorld and nobody else
  for (const m of members) await score(tokens.managerB, m.reviewId, [90], 'b', true);
  assert.deepEqual((await get(`/periods/${period.id}/readiness`, tokens.managerB)).json(), { ready: true });

  // Plant a row the snapshot of this quarter will collide with (the row of the quarter is unique).
  await t.db.insert(t.schema.publicationSnapshots).values({ periodId: period.id, departmentId: world.b.id, formulaVersion: 'weighted-v2', payload: {} });
  const res = await post(`/periods/${period.id}/publish`, tokens.managerB, { version: period.version });
  assert.equal(res.statusCode, 500, res.body);
  assert.equal(res.json().code, 'internal');

  const [row] = await t.db.select().from(t.schema.periods).where(eq(t.schema.periods.id, period.id));
  assert.deepEqual([row?.status, row?.publishedAt, row?.publishedBy, row?.version], ['active', null, null, period.version]);
  const history = await t.db
    .select()
    .from(t.schema.recordChanges)
    .where(and(eq(t.schema.recordChanges.recordType, 'period'), eq(t.schema.recordChanges.recordId, period.id), eq(t.schema.recordChanges.kind, 'published')));
  assert.equal(history.length, 0);
  const snapshots = await t.db.select().from(t.schema.publicationSnapshots).where(eq(t.schema.publicationSnapshots.periodId, period.id));
  assert.equal(snapshots.length, 1, 'only the planted row');
  // The failed attempt left no claim behind: scores are still writable (the quarter is not locked).
  const view = await manager(tokens.managerB, members[0]?.reviewId ?? '');
  assert.equal((await patch(`/reviews/${members[0]?.reviewId}/scores`, tokens.managerB, { version: view.version, scores: [] })).statusCode, 200);
});
