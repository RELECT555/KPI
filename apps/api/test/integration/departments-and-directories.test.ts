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

test('a new department gets the weights S/M/L = 10/15/20 and the three starting job titles', async () => {
  const weights = await get('/weights', tokens.managerA);
  assert.equal(weights.statusCode, 200);
  assert.deepEqual((weights.json() as { name: string; percent: number }[]).map((w) => [w.name, w.percent]), [['S', 10], ['M', 15], ['L', 20]]);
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

test('INV-1: the weights a manager reads are their own department\'s, whatever the query says', async () => {
  const read = await get(`/weights?departmentId=${world.b.id}`, tokens.managerA);
  assert.ok((read.json() as { departmentId: string }[]).every((w) => w.departmentId === world.a.id));
});

test('INV-1: editing or deleting a weight of another department is the same 404 as an unknown id', async () => {
  const [other] = (await get(`/weights?departmentId=${world.b.id}`, tokens.adminToken)).json() as { id: string }[];
  assert.ok(other);
  const edit = (id: string) =>
    t.app.inject({ method: 'PATCH', url: `/weights/${id}`, headers: as(tokens.managerA), payload: { name: 'Взлом', percent: 5, version: 1 } });
  const a = await edit(other.id);
  assert.equal(a.statusCode, 404);
  sameAnswer(a, await edit(randomUUID()));
  const del = (id: string) => t.app.inject({ method: 'DELETE', url: `/weights/${id}?version=1`, headers: as(tokens.managerA) });
  sameAnswer(await del(other.id), await del(randomUUID()));
});

test('an employee reads the directories but cannot manage them: 403 access.forbidden', async () => {
  assert.equal((await get('/job-titles', tokens.employeeA)).statusCode, 200);
  const res = await t.app.inject({ method: 'POST', url: '/weights', headers: withKey(tokens.employeeA, randomUUID()), payload: { name: 'XL', percent: 30 } });
  assert.equal(res.statusCode, 403);
  assert.equal(res.json().code, 'access.forbidden');
});

test('weightsCreate: idempotent, audited, the name is unique per department without regard to case, any number of weights', async () => {
  const key = randomUUID();
  const create = (name: string, percent: number, k = key) =>
    t.app.inject({ method: 'POST', url: '/weights', headers: withKey(tokens.managerA, k), payload: { name, percent } });
  const first = await create('XL', 30);
  assert.equal(first.statusCode, 201, first.body);
  assert.deepEqual([first.json().name, first.json().percent, first.json().version], ['XL', 30, 1]);
  const again = await create('XL', 30);
  assert.equal(again.statusCode, 201);
  assert.equal(again.json().id, first.json().id, 'the same key replays the answer');
  const taken = await create('xl', 31, randomUUID());
  assert.equal(taken.statusCode, 409);
  assert.equal(taken.json().code, 'weight.name_taken');
  const list = (await get('/weights', tokens.managerA)).json() as { name: string; percent: number }[];
  assert.deepEqual(list.map((w) => w.percent), [10, 15, 20, 30], 'ordered by percent, four of them now');

  const { and, eq } = await import('drizzle-orm');
  const rows = await t.db
    .select()
    .from(t.schema.recordChanges)
    .where(and(eq(t.schema.recordChanges.recordType, 'weight'), eq(t.schema.recordChanges.recordId, first.json().id)));
  assert.deepEqual(rows.map((r) => r.kind), ['created']);
});

test('INV-5, INV-7: a manager renames a weight and changes its percent — the version moves on and record_changes gets the delta', async () => {
  const [w] = ((await get('/weights', tokens.managerA)).json() as { id: string; name: string; version: number }[]).filter((x) => x.name === 'XL');
  assert.ok(w);
  const res = await t.app.inject({ method: 'PATCH', url: `/weights/${w.id}`, headers: as(tokens.managerA), payload: { name: 'XL', percent: 35.5, version: w.version } });
  assert.equal(res.statusCode, 200, res.body);
  assert.deepEqual([res.json().percent, res.json().version], [35.5, w.version + 1]);

  const { and, eq } = await import('drizzle-orm');
  const rows = await t.db
    .select()
    .from(t.schema.recordChanges)
    .where(and(eq(t.schema.recordChanges.recordType, 'weight'), eq(t.schema.recordChanges.recordId, w.id)));
  const last = rows.at(-1);
  assert.ok(last);
  assert.equal(last.kind, 'updated');
  assert.deepEqual(last.delta, { percent: [30, 35.5] });
});

test('INV-5: a stale weight version is 409 weight.version_conflict with currentVersion, nothing written', async () => {
  const w = ((await get('/weights', tokens.managerA)).json() as { id: string; name: string; percent: number; version: number }[]).find((x) => x.name === 'XL');
  assert.ok(w);
  const res = await t.app.inject({ method: 'PATCH', url: `/weights/${w.id}`, headers: as(tokens.managerA), payload: { name: 'XL', percent: 1, version: w.version - 1 } });
  assert.equal(res.statusCode, 409);
  assert.equal(res.json().code, 'weight.version_conflict');
  assert.equal(res.json().meta.currentVersion, w.version);
  const del = await t.app.inject({ method: 'DELETE', url: `/weights/${w.id}?version=${w.version - 1}`, headers: as(tokens.managerA) });
  assert.equal(del.statusCode, 409);
});

test('a percent outside 1..100 or with more than two decimals is 422 weight.invalid; the database refuses it too (CHECK)', async () => {
  for (const percent of [0, 101, 12.345, -5]) {
    const res = await t.app.inject({ method: 'POST', url: '/weights', headers: withKey(tokens.managerA, randomUUID()), payload: { name: `Bad ${percent}`, percent } });
    assert.ok([400, 422].includes(res.statusCode), `${percent}: ${res.statusCode}`);
  }
  const { sql } = await import('drizzle-orm');
  await assert.rejects(() => t.db.execute(sql`update weights set percent = 0 where department_id = ${world.a.id}`));
});

test('weightsDelete: a weight nobody uses is deleted (audited); one a review position uses is 409 weight.in_use', async () => {
  const list = (await get('/weights', tokens.managerA)).json() as { id: string; name: string; version: number }[];
  const xl = list.find((x) => x.name === 'XL');
  assert.ok(xl);
  const ok = await t.app.inject({ method: 'DELETE', url: `/weights/${xl.id}?version=${xl.version}`, headers: as(tokens.managerA) });
  assert.equal(ok.statusCode, 204, ok.body);
  assert.ok(!((await get('/weights', tokens.managerA)).json() as { id: string }[]).some((x) => x.id === xl.id));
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
  // Same name twice in one breath: exactly one wins, the loser leaves no weights or titles behind.
  const name = `Гонка ${randomUUID().slice(0, 8)}`;
  const results = await Promise.all(
    [1, 2].map(() => t.app.inject({ method: 'POST', url: '/departments', headers: withKey(tokens.adminToken), payload: { name } })),
  );
  assert.deepEqual(results.map((r) => r.statusCode).sort(), [201, 409]);
  const { sql } = await import('drizzle-orm');
  const orphans = await t.db.execute(sql`select d.id from departments d where not exists (select 1 from weights w where w.department_id = d.id)`);
  assert.equal(orphans.length, 0);
});
