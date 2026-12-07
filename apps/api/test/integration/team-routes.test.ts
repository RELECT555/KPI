import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { as, buildWorld, startTestApp, tokenOf, withKey, type TestApp, type World } from './app.js';

// The four team routes over HTTP, on the real container. Azure is not configured
// in tests, so the cache is filled straight into the table.
let t: TestApp;
let w: World;
let manager: string;
let employee: string;
let admin: string;

const person = async (name: string, email: string) => {
  const [row] = await t.db.insert(t.schema.azurePeople).values({ externalId: `ext-${name}`, name, email, syncedAt: new Date() }).returning();
  if (!row) throw new Error('person not created');
  return row;
};

before(async () => {
  t = await startTestApp();
  w = await buildWorld(t);
  manager = await tokenOf(t, w.a.manager);
  employee = await tokenOf(t, w.a.employee);
  admin = await tokenOf(t, w.admin.email);
});

after(async () => {
  await t?.stop();
});

const add = (token: string, payload: unknown, key?: string) =>
  t.app.inject({ method: 'POST', url: '/team/members', headers: withKey(token, key), payload: payload as object });

test('anonymous: 401 before 422 on every route', async () => {
  for (const [method, url, payload] of [
    ['POST', '/team/members', { nonsense: true }],
    ['POST', '/azure/people/sync', undefined],
    ['GET', '/azure/people?limit=abc', undefined],
    ['DELETE', '/team/members/not-a-uuid', undefined],
  ] as const) {
    const res = await t.app.inject({ method, url, payload });
    assert.equal(res.statusCode, 401, `${method} ${url}`);
  }
});

test('an employee is forbidden on all four', async () => {
  const h = withKey(employee);
  const codes = [
    (await t.app.inject({ method: 'GET', url: '/azure/people', headers: h })).statusCode,
    (await t.app.inject({ method: 'POST', url: '/azure/people/sync', headers: h, payload: { organization: 'acme', pat: 'x' } })).statusCode,
    (await add(employee, { azurePersonId: randomUUID(), role: 'employee', jobTitleId: w.a.jobTitleIds['Разработчик'] })).statusCode,
    (await t.app.inject({ method: 'DELETE', url: `/team/members/${randomUUID()}`, headers: h })).statusCode,
  ];
  assert.deepEqual(codes, [403, 403, 403, 403]);
});

test('list: limit must be a positive whole number up to 100', async () => {
  for (const q of ['limit=abc', 'limit=0', 'limit=1.5', 'limit=101', 'limit=Infinity', 'limit=']) {
    const res = await t.app.inject({ method: 'GET', url: `/azure/people?${q}`, headers: as(manager) });
    assert.equal(res.statusCode, 422, q);
  }
  const ok = await t.app.inject({ method: 'GET', url: '/azure/people?limit=2', headers: as(manager) });
  assert.equal(ok.statusCode, 200);
  assert.deepEqual(Object.keys(ok.json() as object).sort(), ['items', 'nextCursor']);
});

test('INV-1: a hidden person and a missing id answer with identical bodies', async () => {
  const hidden = await person('Hidden Hannah', w.b.employee.toUpperCase());
  const developer = w.a.jobTitleIds['Разработчик'];
  const forHidden = await add(manager, { azurePersonId: hidden.id, role: 'employee', jobTitleId: developer });
  const forMissing = await add(manager, { azurePersonId: randomUUID(), role: 'employee', jobTitleId: developer });
  assert.equal(forHidden.statusCode, 404);
  assert.equal(forMissing.statusCode, 404);
  // Only the per-request id may differ.
  const bare = (r: { body: string }) => r.body.replace(/"requestId":"[^"]+"/, '"requestId":"-"');
  assert.equal(bare(forHidden), bare(forMissing));
  assert.equal((forHidden.json() as { code: string }).code, 'azure_person.not_found');

  const listed = await t.app.inject({ method: 'GET', url: '/azure/people?q=hannah', headers: as(manager) });
  assert.deepEqual((listed.json() as { items: unknown[] }).items, []);
});

test('add: 201 with a pending user, replay with the same key returns the same user once', async () => {
  const p = await person('Pending Pete', 'pete@example.test');
  const key = randomUUID();
  const body = { azurePersonId: p.id, role: 'employee', jobTitleId: w.a.jobTitleIds['Разработчик'] };
  const first = await add(manager, body, key);
  assert.equal(first.statusCode, 201, first.body);
  const user = first.json() as { id: string; status: string; email: string; departmentId: string };
  assert.equal(user.status, 'pending');
  assert.equal(user.email, 'pete@example.test');
  assert.equal(user.departmentId, w.a.id);
  assert.ok(!('passwordHash' in user));

  const replay = await add(manager, body, key);
  assert.equal(replay.statusCode, 201);
  assert.equal((replay.json() as { id: string }).id, user.id);
  const rows = await t.db.select().from(t.schema.users);
  assert.equal(rows.filter((r) => r.email === 'pete@example.test').length, 1);

  const other = await add(manager, body);
  assert.equal(other.statusCode, 404, 'the person is linked now: hidden');

  const removed = await t.app.inject({ method: 'DELETE', url: `/team/members/${user.id}`, headers: as(manager) });
  assert.equal(removed.statusCode, 204);
  assert.equal(removed.body, '');
});

test('usersList carries the picture kept for a member added from the directory, and null for one without', async () => {
  const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
  const [row] = await t.db
    .insert(t.schema.azurePeople)
    .values({ externalId: 'ext-Pictured Paula', name: 'Pictured Paula', email: 'paula@example.test', syncedAt: new Date(), avatar: PNG, avatarType: 'image/png', avatarFetchedAt: new Date() })
    .returning();
  if (!row) throw new Error('person not created');
  const faceless = await person('Faceless Fred', 'fred@example.test');
  const developer = w.a.jobTitleIds['Разработчик'];
  assert.equal((await add(manager, { azurePersonId: row.id, role: 'employee', jobTitleId: developer })).statusCode, 201);
  assert.equal((await add(manager, { azurePersonId: faceless.id, role: 'employee', jobTitleId: developer })).statusCode, 201);

  const listed = (await t.app.inject({ method: 'GET', url: '/users?role=employee', headers: as(manager) })).json() as Array<{ email: string; avatar: string | null }>;
  const avatarOf = (email: string) => listed.find((u) => u.email === email)?.avatar;
  assert.equal(avatarOf('paula@example.test'), `data:image/png;base64,${Buffer.from(PNG).toString('base64')}`);
  assert.equal(avatarOf('fred@example.test'), null, 'asked and none: null, not a missing key');
  assert.equal(avatarOf(w.a.employee), null, 'an account that was never linked to a person has none');

  for (const email of ['paula@example.test', 'fred@example.test']) {
    await t.app.inject({ method: 'DELETE', url: `/team/members/${await idOf(email)}`, headers: as(manager) });
  }
});

test('remove: a member with a password is 409 team_member.in_use; another department is 404', async () => {
  const inUse = await t.app.inject({ method: 'DELETE', url: `/team/members/${await idOf(w.a.employee)}`, headers: as(manager) });
  assert.equal(inUse.statusCode, 409);
  const foreign = await t.app.inject({ method: 'DELETE', url: `/team/members/${await idOf(w.b.employee)}`, headers: as(manager) });
  assert.equal(foreign.statusCode, 404);
});

test('a manager adding role=manager needs user.manage: forbidden; an administrator may', async () => {
  const p = await person('Future Boss', 'boss@example.test');
  const forbidden = await add(manager, { azurePersonId: p.id, role: 'manager' });
  assert.equal(forbidden.statusCode, 403);
  // The administrator names the department; department A already has a manager: 409, not 403.
  const byAdmin = await add(admin, { azurePersonId: p.id, role: 'manager', departmentId: w.a.id });
  assert.equal(byAdmin.statusCode, 409);
});

test('sync needs the organization NAME and a token in the body: anything else is 422 before Azure is asked', async () => {
  const send = (payload?: Record<string, unknown>) =>
    t.app.inject({ method: 'POST', url: '/azure/people/sync', headers: as(manager), ...(payload === undefined ? {} : { payload }) });
  for (const payload of [undefined, {}, { pat: 'x' }, { organization: 'acme' }, { organization: 'acme', pat: ' ' }, { organization: 'https://dev.azure.com/acme', pat: 'x' }, { organization: 'a/b', pat: 'x' }]) {
    const res = await send(payload);
    assert.equal(res.statusCode, 422, JSON.stringify(payload));
    assert.ok(!res.body.includes('"pat":"x"'), 'the token is not echoed back');
  }
});

test('sync does not need an Idempotency-Key: nothing of the call is stored', async () => {
  const res = await t.app.inject({ method: 'POST', url: '/azure/people/sync', headers: as(manager), payload: { organization: 'a/b', pat: 'x' } });
  assert.equal(res.statusCode, 422);
  assert.equal((res.json() as { code: string }).code, 'validation.invalid', 'refused for its body, not for a missing key');
  assert.ok(!(res.json() as { meta: { issues: Array<{ instancePath: string }> } }).meta.issues.some((i) => i.instancePath.includes('idempotency')));
});

async function idOf(email: string): Promise<string> {
  const rows = await t.db.select().from(t.schema.users);
  const row = rows.find((r) => r.email === email);
  if (!row) throw new Error(`no user ${email}`);
  return row.id;
}
