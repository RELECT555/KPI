import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { as, buildWorld, tokenOf, withKey, startTestApp, type TestApp, type World } from './app.js';

// Phase 2 "done" on a real database: INV-1 on directories (a foreign department
// is a 404 indistinguishable from a missing one), the S/M/L scale keeps its
// `version` and writes `record_changes` (INV-5, INV-7), creation is idempotent
// (INV-6), the audit trail is append-only.
let t: TestApp;
let world: World;
let tokens: { adminToken: string; managerA: string; managerB: string; employeeA: string };

before(async () => {
  t = await startTestApp();
  world = await buildWorld(t);
  tokens = {
    adminToken: await tokenOf(t, world.admin.email),
    managerA: await tokenOf(t, world.a.manager),
    managerB: await tokenOf(t, world.b.manager),
    employeeA: await tokenOf(t, world.a.employee),
  };
});

after(async () => {
  await t?.stop();
});

const get = (url: string, token: string) => t.app.inject({ method: 'GET', url, headers: as(token) });

// The envelope is the same except for the per-request id.
const sameAnswer = (x: { statusCode: number; json: () => unknown }, y: { statusCode: number; json: () => unknown }) => {
  const strip = (r: typeof x) => ({ status: r.statusCode, body: { ...(r.json() as Record<string, unknown>), meta: {} } });
  assert.deepEqual(strip(x), strip(y));
};

test('a new department gets the scale 10/15/20 and the three starting job titles', async () => {
  const scale = await get('/weight-scale', tokens.managerA);
  assert.equal(scale.statusCode, 200);
  assert.deepEqual({ s: scale.json().s, m: scale.json().m, l: scale.json().l }, { s: 10, m: 15, l: 20 });
  const titles = await get('/job-titles', tokens.managerA);
  assert.deepEqual((titles.json() as { name: string }[]).map((j) => j.name).sort(), ['Аналитик', 'Дизайнер', 'Разработчик']);
});

test('INV-1: job titles list contains only the department of the viewer, a foreign departmentId is ignored', async () => {
  const own = await get('/job-titles', tokens.managerA);
  const withForeignParam = await get(`/job-titles?departmentId=${world.b.id}`, tokens.managerA);
  for (const res of [own, withForeignParam]) {
    assert.equal(res.statusCode, 200);
    assert.ok((res.json() as { departmentId: string }[]).every((j) => j.departmentId === world.a.id));
  }
});

test('INV-1: renaming or deleting a job title of another department is the same 404 as an unknown id', async () => {
  const foreignId = world.b.jobTitleIds['Аналитик'];
  assert.ok(foreignId);
  const rename = (id: string) =>
    t.app.inject({ method: 'PATCH', url: `/job-titles/${id}`, headers: as(tokens.managerA), payload: { name: 'Взлом', version: 1 } });
  const foreign = await rename(foreignId);
  const missing = await rename(randomUUID());
  assert.equal(foreign.statusCode, 404);
  sameAnswer(foreign, missing);

  const del = (id: string) => t.app.inject({ method: 'DELETE', url: `/job-titles/${id}?version=1`, headers: as(tokens.managerA) });
  sameAnswer(await del(foreignId), await del(randomUUID()));
  // Nothing happened to it.
  const stillThere = await get(`/job-titles?departmentId=${world.b.id}`, tokens.adminToken);
  assert.ok((stillThere.json() as { name: string }[]).some((j) => j.name === 'Аналитик'));
});

test('INV-1: the scale a manager reads and writes is their own department\'s, whatever the query says', async () => {
  const read = await get(`/weight-scale?departmentId=${world.b.id}`, tokens.managerA);
  assert.equal(read.json().departmentId, world.a.id);
});

test('an employee reads the directories but cannot manage them: 403 access.forbidden', async () => {
  assert.equal((await get('/job-titles', tokens.employeeA)).statusCode, 200);
  const res = await t.app.inject({ method: 'PUT', url: '/weight-scale', headers: as(tokens.employeeA), payload: { s: 5, m: 10, l: 15, version: 1 } });
  assert.equal(res.statusCode, 403);
  assert.equal(res.json().code, 'access.forbidden');
});

test('INV-5, INV-7: a manager edits the S/M/L scale — the version moves on and record_changes gets the delta', async () => {
  const before = await get('/weight-scale', tokens.managerA);
  const version = before.json().version as number;
  const res = await t.app.inject({
    method: 'PUT',
    url: '/weight-scale',
    headers: as(tokens.managerA),
    payload: { s: 10, m: 18, l: 25, version },
  });
  assert.equal(res.statusCode, 200);
  assert.equal(res.json().version, version + 1);
  assert.deepEqual({ s: res.json().s, m: res.json().m, l: res.json().l }, { s: 10, m: 18, l: 25 });

  const { and, eq } = await import('drizzle-orm');
  const rows = await t.db
    .select()
    .from(t.schema.recordChanges)
    .where(and(eq(t.schema.recordChanges.recordType, 'weight_scale'), eq(t.schema.recordChanges.departmentId, world.a.id)));
  const last = rows.at(-1);
  assert.ok(last);
  assert.equal(last.kind, 'updated');
  assert.equal(last.recordVersion, version + 1);
  assert.deepEqual(last.delta, { m: [15, 18], l: [20, 25] });
});

test('INV-5: a stale scale version is 409 weight_scale.version_conflict with currentVersion, nothing written', async () => {
  const current = (await get('/weight-scale', tokens.managerA)).json().version as number;
  const res = await t.app.inject({
    method: 'PUT',
    url: '/weight-scale',
    headers: as(tokens.managerA),
    payload: { s: 1, m: 2, l: 3, version: current - 1 },
  });
  assert.equal(res.statusCode, 409);
  assert.equal(res.json().code, 'weight_scale.version_conflict');
  assert.equal(res.json().meta.currentVersion, current);
  assert.equal((await get('/weight-scale', tokens.managerA)).json().s, 10);
});

test('S < M < L inside 1..100: anything else is 422 weight_scale.invalid', async () => {
  const version = (await get('/weight-scale', tokens.managerA)).json().version as number;
  for (const bad of [{ s: 15, m: 15, l: 20 }, { s: 0, m: 5, l: 10 }, { s: 10, m: 20, l: 101 }]) {
    const res = await t.app.inject({ method: 'PUT', url: '/weight-scale', headers: as(tokens.managerA), payload: { ...bad, version } });
    assert.equal(res.statusCode, 422);
    assert.equal(res.json().code, 'weight_scale.invalid');
  }
});

test('the database itself refuses a scale that breaks S < M < L (CHECK), whatever the code does', async () => {
  const { sql } = await import('drizzle-orm');
  await assert.rejects(() => t.db.execute(sql`update weight_scales set s = 30 where department_id = ${world.a.id}`));
});

test('jobTitlesCreate: idempotent, audited, name unique per department without regard to case', async () => {
  const key = randomUUID();
  const create = (name: string, k = key) =>
    t.app.inject({ method: 'POST', url: '/job-titles', headers: withKey(tokens.managerA, k), payload: { name } });
  const first = await create('Tester');
  const replay = await create('Tester');
  assert.equal(first.statusCode, 201);
  assert.equal(replay.statusCode, 201);
  assert.equal(first.json().id, replay.json().id);
  const mismatch = await create('Другое');
  assert.equal(mismatch.statusCode, 422);
  assert.equal(mismatch.json().code, 'idempotency.mismatch');

  const dup = await create('tester', randomUUID());
  assert.equal(dup.statusCode, 409);
  assert.equal(dup.json().code, 'job_title.name_taken');

  // The same name in ANOTHER department is fine.
  const other = await t.app.inject({ method: 'POST', url: '/job-titles', headers: withKey(tokens.managerB), payload: { name: 'Tester' } });
  assert.equal(other.statusCode, 201);

  const { and, eq } = await import('drizzle-orm');
  const audit = await t.db
    .select()
    .from(t.schema.recordChanges)
    .where(and(eq(t.schema.recordChanges.recordType, 'job_title'), eq(t.schema.recordChanges.recordId, first.json().id)));
  assert.equal(audit.length, 1);
  assert.equal(audit[0]?.kind, 'created');
});

test('jobTitlesUpdate bumps the version; a stale one is 409 job_title.version_conflict', async () => {
  const created = await t.app.inject({ method: 'POST', url: '/job-titles', headers: withKey(tokens.managerA), payload: { name: 'Архитектор' } });
  const { id, version } = created.json() as { id: string; version: number };
  const renamed = await t.app.inject({ method: 'PATCH', url: `/job-titles/${id}`, headers: as(tokens.managerA), payload: { name: 'Главный архитектор', version } });
  assert.equal(renamed.statusCode, 200);
  assert.equal(renamed.json().version, version + 1);
  const stale = await t.app.inject({ method: 'PATCH', url: `/job-titles/${id}`, headers: as(tokens.managerA), payload: { name: 'Ещё раз', version } });
  assert.equal(stale.statusCode, 409);
  assert.equal(stale.json().code, 'job_title.version_conflict');
  assert.equal(stale.json().meta.currentVersion, version + 1);
});

test('jobTitlesDelete: a title an employee holds is 409 job_title.in_use, a free one is gone', async () => {
  const used = world.a.jobTitleIds['Разработчик'];
  assert.ok(used);
  const blocked = await t.app.inject({ method: 'DELETE', url: `/job-titles/${used}?version=1`, headers: as(tokens.managerA) });
  assert.equal(blocked.statusCode, 409);
  assert.equal(blocked.json().code, 'job_title.in_use');

  const free = await t.app.inject({ method: 'POST', url: '/job-titles', headers: withKey(tokens.managerA), payload: { name: 'Стажёр' } });
  const deleted = await t.app.inject({ method: 'DELETE', url: `/job-titles/${free.json().id}?version=${free.json().version}`, headers: as(tokens.managerA) });
  assert.equal(deleted.statusCode, 204);
  const titles = await get('/job-titles', tokens.managerA);
  assert.ok(!(titles.json() as { name: string }[]).some((j) => j.name === 'Стажёр'));
});

test('an administrator names the department with ?departmentId=; a manager cannot create in another one', async () => {
  const viaAdmin = await t.app.inject({
    method: 'POST',
    url: '/job-titles',
    headers: withKey(tokens.adminToken),
    payload: { name: 'Методолог', departmentId: world.b.id },
  });
  assert.equal(viaAdmin.statusCode, 201);
  assert.equal(viaAdmin.json().departmentId, world.b.id);

  const viaManager = await t.app.inject({
    method: 'POST',
    url: '/job-titles',
    headers: withKey(tokens.managerA),
    payload: { name: 'Подмена', departmentId: world.b.id },
  });
  assert.equal(viaManager.statusCode, 201);
  assert.equal(viaManager.json().departmentId, world.a.id);

  const noDepartment = await t.app.inject({ method: 'POST', url: '/job-titles', headers: withKey(tokens.adminToken), payload: { name: 'Без отдела' } });
  assert.equal(noDepartment.statusCode, 422);
});

test('departments: only user.manage lists and creates them; departmentsMe is the own one; names are unique', async () => {
  assert.equal((await get('/departments', tokens.managerA)).statusCode, 403);
  const list = await get('/departments', tokens.adminToken);
  assert.equal(list.statusCode, 200);
  assert.ok((list.json() as unknown[]).length >= 2);

  assert.equal((await get('/departments/me', tokens.managerA)).json().id, world.a.id);
  assert.equal((await get('/departments/me', tokens.adminToken)).statusCode, 404);

  const dup = await t.app.inject({ method: 'POST', url: '/departments', headers: withKey(tokens.adminToken), payload: { name: 'dept a' } });
  assert.equal(dup.statusCode, 409);
  assert.equal(dup.json().code, 'department.name_taken');

  const dept = (await get('/departments/me', tokens.managerA)).json() as { id: string; version: number };
  const rename = await t.app.inject({ method: 'PATCH', url: `/departments/${dept.id}`, headers: as(tokens.adminToken), payload: { name: 'Dept A+', version: dept.version } });
  assert.equal(rename.statusCode, 200);
  const stale = await t.app.inject({ method: 'PATCH', url: `/departments/${dept.id}`, headers: as(tokens.adminToken), payload: { name: 'Ещё', version: dept.version } });
  assert.equal(stale.statusCode, 409);
  assert.equal(stale.json().code, 'department.version_conflict');
});

test('INV-7: record_changes is append-only — UPDATE and DELETE are rejected by the database', async () => {
  const { sql } = await import('drizzle-orm');
  // Drizzle wraps the driver error: the trigger's message is in `cause`.
  const appendOnly = (e: unknown) => /append-only/.test(String((e as { cause?: unknown }).cause));
  await assert.rejects(() => t.db.execute(sql`update record_changes set kind = 'deleted'`), appendOnly);
  await assert.rejects(() => t.db.execute(sql`delete from record_changes`), appendOnly);
});

test('a failure after the department row leaves no half-made department (the whole creation is one transaction)', async () => {
  // Same name twice in one breath: exactly one wins, the loser leaves no scale or titles behind.
  const name = `Гонка ${randomUUID().slice(0, 8)}`;
  const results = await Promise.all(
    [1, 2].map(() => t.app.inject({ method: 'POST', url: '/departments', headers: withKey(tokens.adminToken), payload: { name } })),
  );
  assert.deepEqual(results.map((r) => r.statusCode).sort(), [201, 409]);
  const { sql } = await import('drizzle-orm');
  const orphans = await t.db.execute(sql`select d.id from departments d left join weight_scales w on w.department_id = d.id where w.id is null`);
  assert.equal(orphans.length, 0);
});
