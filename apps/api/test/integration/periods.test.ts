import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import type { DepartmentId, PeriodId, UserId } from '../../src/shared/ids/index.js';
import { as, addUser, buildWorld, startTestApp, tokenOf, withKey, type TestApp, type World } from './app.js';

// Phase 5 "done" on a real database: a second active quarter is 409, the roster
// is fixed at creation, INV-1 on quarters, INV-2 through the lock ports,
// creation is idempotent (INV-6) and audited (INV-7).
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

const get = (url: string, token: string) => t.app.inject({ method: 'GET', url, headers: as(token) });
const create = (token: string, year: number, quarter: number, key?: string) =>
  t.app.inject({ method: 'POST', url: '/periods', headers: withKey(token, key), payload: { year, quarter } });

const sameAnswer = (x: { statusCode: number; json: () => unknown }, y: { statusCode: number; json: () => unknown }) => {
  const strip = (r: typeof x) => ({ status: r.statusCode, body: { ...(r.json() as Record<string, unknown>), meta: {} } });
  assert.deepEqual(strip(x), strip(y));
};

let firstPeriodId = '';

test('no quarters yet: periodsCurrent is 404 period.not_found, the list is empty', async () => {
  const current = await get('/periods/current', tokens.managerA);
  assert.equal(current.statusCode, 404);
  assert.equal(current.json().code, 'period.not_found');
  assert.deepEqual((await get('/periods', tokens.managerA)).json(), []);
  assert.equal((await get('/users/me', tokens.managerA)).json().currentPeriod, null);
});

test('a manager creates a quarter: the server names it, dates it, and the roster is the current employees only', async () => {
  const res = await create(tokens.managerA, 2026, 1);
  assert.equal(res.statusCode, 201);
  const body = res.json();
  firstPeriodId = body.id;
  assert.deepEqual(
    { title: body.title, startsOn: body.startsOn, endsOn: body.endsOn, deadlineOn: body.deadlineOn, status: body.status, publishedAt: body.publishedAt },
    { title: 'Q1 2026', startsOn: '2026-01-01', endsOn: '2026-03-31', deadlineOn: '2026-04-14', status: 'active', publishedAt: null },
  );
  assert.equal(body.departmentId, world.a.id);

  const { eq } = await import('drizzle-orm');
  const roster = await t.db.select().from(t.schema.periodParticipants).where(eq(t.schema.periodParticipants.periodId, body.id));
  assert.equal(roster.length, 1, 'the employee is in, the manager is not');
  assert.equal(roster[0]?.jobTitleId, world.a.jobTitleIds['Разработчик']);
});

test('INV-7: the creation is in record_changes with the department of the quarter', async () => {
  const { and, eq } = await import('drizzle-orm');
  const rows = await t.db
    .select()
    .from(t.schema.recordChanges)
    .where(and(eq(t.schema.recordChanges.recordType, 'period'), eq(t.schema.recordChanges.recordId, firstPeriodId)));
  assert.equal(rows.length, 1);
  assert.equal(rows[0]?.kind, 'created');
  assert.equal(rows[0]?.departmentId, world.a.id);
  assert.deepEqual(rows[0]?.delta, { title: [null, 'Q1 2026'], participants: [null, 1] });
});

test('one active quarter per department: the second is 409 period.active_exists, whatever the quarter', async () => {
  const res = await create(tokens.managerA, 2026, 2);
  assert.equal(res.statusCode, 409);
  assert.equal(res.json().code, 'period.active_exists');
  assert.equal((await get('/periods', tokens.managerA)).json().length, 1);
});

test('the database itself allows one active quarter per department (partial unique index)', async () => {
  const { sql } = await import('drizzle-orm');
  await assert.rejects(
    () =>
      t.db.execute(sql`
        insert into periods (department_id, year, quarter, title, starts_on, ends_on, deadline_on)
        values (${world.a.id}, 2030, 1, 'Q1 2030', '2030-01-01', '2030-03-31', '2030-04-14')`),
    (e: unknown) => /periods_one_active_per_department_uq/.test(String((e as { cause?: unknown }).cause)),
  );
});

test('other departments are independent: B creates its own active quarter', async () => {
  assert.equal((await create(tokens.managerB, 2026, 1)).statusCode, 201);
});

test('INV-6: the same key and body returns the same quarter; the same key with another body is 422 idempotency.mismatch', async () => {
  const { and, eq } = await import('drizzle-orm');
  // Publish B's quarter by hand (the publication route is `publications`), then create the next one idempotently.
  await t.db
    .update(t.schema.periods)
    .set({ status: 'published', publishedAt: new Date() })
    .where(and(eq(t.schema.periods.departmentId, world.b.id), eq(t.schema.periods.status, 'active')));
  const k2 = randomUUID();
  const first = await create(tokens.managerB, 2026, 2, k2);
  const replay = await create(tokens.managerB, 2026, 2, k2);
  assert.equal(first.statusCode, 201);
  assert.equal(replay.statusCode, 201);
  assert.equal(replay.json().id, first.json().id);
  assert.equal((await get('/periods', tokens.managerB)).json().length, 2);
  const mismatch = await create(tokens.managerB, 2026, 3, k2);
  assert.equal(mismatch.statusCode, 422);
  assert.equal(mismatch.json().code, 'idempotency.mismatch');
});

test('INV-1: a quarter of another department is the same 404 as an unknown id; lists and current stay inside', async () => {
  const foreign = await get(`/periods/${firstPeriodId}`, tokens.managerB);
  const missing = await get(`/periods/${randomUUID()}`, tokens.managerB);
  assert.equal(foreign.statusCode, 404);
  sameAnswer(foreign, missing);

  const list = (await get('/periods', tokens.managerB)).json() as { departmentId: string }[];
  assert.ok(list.every((p) => p.departmentId === world.b.id));
  assert.equal((await get('/periods/current', tokens.managerB)).json().departmentId, world.b.id);
});

test('an employee reads quarters but cannot create one: 403 access.forbidden; an administrator outside a department has none', async () => {
  assert.equal((await get('/periods', tokens.employeeA)).statusCode, 200);
  assert.equal((await get(`/periods/${firstPeriodId}`, tokens.employeeA)).json().id, firstPeriodId);
  const denied = await create(tokens.employeeA, 2026, 3);
  assert.equal(denied.statusCode, 403);
  assert.equal(denied.json().code, 'access.forbidden');
  assert.equal((await get('/periods', tokens.admin)).statusCode, 403);
});

test('year and quarter out of range: 422 period.invalid', async () => {
  for (const [year, quarter] of [[1990, 1], [2026, 5], [2026, 0]] as const) {
    const res = await create(tokens.managerA, year, quarter);
    assert.equal(res.statusCode, 422);
    assert.equal(res.json().code, 'period.invalid');
  }
});

test('a new employee does not enter the open quarter; usersMe shows the current one', async () => {
  const { eq } = await import('drizzle-orm');
  await addUser(t, {
    email: 'late-a@example.test',
    role: 'employee',
    departmentId: world.a.id,
    jobTitleId: world.a.jobTitleIds['Аналитик'] ?? null,
  });
  const roster = await t.db.select().from(t.schema.periodParticipants).where(eq(t.schema.periodParticipants.periodId, firstPeriodId));
  assert.equal(roster.length, 1);

  const me = (await get('/users/me', tokens.employeeA)).json();
  assert.equal(me.currentPeriod.id, firstPeriodId);
  assert.equal(me.currentPeriod.status, 'active');
  assert.equal(me.currentPeriod.deadline, '2026-04-14');
});

test('INV-2: once the latest quarter is published (no active one) the weight scale answers 409 period.locked; a new quarter opens it again', async () => {
  const current = (await get('/weight-scale', tokens.managerB)).json() as { s: number; m: number; l: number; version: number };
  const scale = { s: current.s, m: current.m, l: current.l, version: current.version };
  const put = () => t.app.inject({ method: 'PUT', url: '/weight-scale', headers: as(tokens.managerB), payload: scale });
  // B has an active quarter (2026 Q2) → writable.
  assert.equal((await put()).statusCode, 200);

  const { and, eq } = await import('drizzle-orm');
  await t.db
    .update(t.schema.periods)
    .set({ status: 'published', publishedAt: new Date() })
    .where(and(eq(t.schema.periods.departmentId, world.b.id), eq(t.schema.periods.status, 'active')));
  const locked = await put();
  assert.equal(locked.statusCode, 409);
  assert.equal(locked.json().code, 'period.locked');

  // Department A still has an active quarter: its scale stays writable.
  const a = (await get('/weight-scale', tokens.managerA)).json() as { s: number; m: number; l: number; version: number };
  const keep = { s: a.s, m: a.m, l: a.l, version: a.version };
  assert.equal((await t.app.inject({ method: 'PUT', url: '/weight-scale', headers: as(tokens.managerA), payload: keep })).statusCode, 200);

  assert.equal((await create(tokens.managerB, 2026, 3)).statusCode, 201);
  const reopened = await t.app.inject({
    method: 'PUT',
    url: '/weight-scale',
    headers: as(tokens.managerB),
    payload: { ...scale, version: scale.version + 1 },
  });
  assert.equal(reopened.statusCode, 200);
});

test('INV-2: PeriodWrites — a write into a published quarter is period.locked, publishing flips it exactly once', async () => {
  const { withUnitOfWork } = await import('../../src/platform/unit-of-work/index.js');
  const { DrizzlePeriodRepository, buildPeriodsModule } = await import('../../src/modules/periods/periods-module.js');
  const { brand } = await import('../../src/shared/ids/index.js');
  const { eq } = await import('drizzle-orm');
  const periods = buildPeriodsModule({
    plan: { catalog: async () => [], publishedMetrics: async () => null, resetListener: () => { throw new Error('unused'); } },
    periods: new DrizzlePeriodRepository(),
    // Not used by the two ports under test.
    employees: { listActiveEmployeesInTx: async () => [] },
    listeners: [],
    checker: { can: async () => false },
    recorder: { recordInTx: async () => {} },
    idempotency: { withTx: () => { throw new Error('unused'); }, claim: async () => ({ kind: 'fresh' }), complete: async () => {} },
    runInTx: withUnitOfWork,
    clock: { now: () => new Date() },
    ids: { uuid: () => randomUUID() },
  });
  const departmentId = brand<DepartmentId>(world.a.id);
  const periodId = brand<PeriodId>(firstPeriodId);
  const publisher = brand<UserId>(randomUUID());

  const open = await withUnitOfWork((tx) => periods.writes.lockForWriteInTx(tx, departmentId, periodId));
  assert.ok(open.ok);
  const foreign = await withUnitOfWork((tx) =>
    periods.writes.lockForWriteInTx(tx, brand<DepartmentId>(world.b.id), periodId),
  );
  assert.ok(!foreign.ok);
  assert.equal(foreign.error.code, 'period.not_found');

  const [row] = await t.db.select().from(t.schema.users).where(eq(t.schema.users.email, world.a.manager));
  assert.ok(row);
  const published = await withUnitOfWork((tx) =>
    periods.writes.markPublishedInTx(tx, { departmentId, periodId, version: 1, publishedBy: brand(row.id), now: new Date() }),
  );
  assert.ok(published.ok);
  assert.equal(published.value.status, 'published');
  assert.equal(published.value.version, 2);

  const locked = await withUnitOfWork((tx) => periods.writes.lockForWriteInTx(tx, departmentId, periodId));
  assert.ok(!locked.ok);
  assert.equal(locked.error.code, 'period.locked');
  const again = await withUnitOfWork((tx) =>
    periods.writes.markPublishedInTx(tx, { departmentId, periodId, version: 2, publishedBy: publisher, now: new Date() }),
  );
  assert.ok(!again.ok);
  assert.equal(again.error.code, 'period.already_published');

  const [after] = await t.db.select().from(t.schema.periods).where(eq(t.schema.periods.id, firstPeriodId));
  assert.equal(after?.status, 'published');
  assert.equal(after?.publishedBy, row.id);
});
