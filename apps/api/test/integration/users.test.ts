import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { as, addUser, buildWorld, login, startTestApp, tokenOf, withKey, type TestApp, type World } from './app.js';

// Account administration on a real database: INV-1 on the list and by-id routes,
// the one-time password shown once, INV-5 versions, the protections of
// 05-access §8, INV-7 history without secrets, and the job-title change
// (INV-8 flow, Q-K15) carrying the participant of the active quarter along.
let t: TestApp;
let world: World;
let tokens: { managerA: string; managerB: string; employeeA: string; admin: string };
let ids: { employeeA: string; managerA: string; employeeB: string };

interface UserBody {
  id: string;
  email: string;
  role: string;
  jobTitleId: string | null;
  status: string;
  version: number;
}

before(async () => {
  t = await startTestApp();
  world = await buildWorld(t);
  tokens = {
    managerA: await tokenOf(t, world.a.manager),
    managerB: await tokenOf(t, world.b.manager),
    employeeA: await tokenOf(t, world.a.employee),
    admin: await tokenOf(t, world.admin.email),
  };
  const listA = (await get('/users', tokens.managerA)).json() as UserBody[];
  const listB = (await get('/users', tokens.managerB)).json() as UserBody[];
  const byEmail = (list: UserBody[], email: string) => list.find((u) => u.email === email)?.id ?? '';
  ids = {
    employeeA: byEmail(listA, world.a.employee),
    managerA: byEmail(listA, world.a.manager),
    employeeB: byEmail(listB, world.b.employee),
  };
});

after(async () => {
  await t?.stop();
});

const get = (url: string, token: string) => t.app.inject({ method: 'GET', url, headers: as(token) });
const send = (method: 'POST' | 'PATCH' | 'PUT', url: string, token: string, payload?: unknown, key?: string) =>
  t.app.inject({ method, url, headers: method === 'PATCH' || method === 'PUT' ? as(token) : withKey(token, key), payload: payload ?? {} });

const sameAnswer = (x: { statusCode: number; json: () => unknown }, y: { statusCode: number; json: () => unknown }) => {
  const strip = (r: typeof x) => ({ status: r.statusCode, body: { ...(r.json() as Record<string, unknown>), meta: {} } });
  assert.deepEqual(strip(x), strip(y));
};

const history = async (recordId: string) => {
  const { and, asc, eq } = await import('drizzle-orm');
  const c = t.schema.recordChanges;
  return t.db.select().from(c).where(and(eq(c.recordType, 'user'), eq(c.recordId, recordId))).orderBy(asc(c.createdAt));
};

const newEmployee = (email: string, key?: string) => ({
  payload: { email, displayName: 'Created Person', role: 'employee', isAdmin: false, departmentId: world.a.id, jobTitleId: world.a.jobTitleIds['Аналитик'] },
  key,
});

test('INV-1: usersList is the viewer\'s department, narrowed by ?role=, and carries no secret', async () => {
  const a = await get('/users', tokens.managerA);
  assert.equal(a.statusCode, 200);
  assert.deepEqual((a.json() as UserBody[]).map((u) => u.email).sort(), [world.a.employee, world.a.manager].sort());
  assert.ok(!/password|hash|epoch/i.test(a.body), 'no credential field in the DTO');

  const employees = (await get('/users?role=employee', tokens.managerA)).json() as UserBody[];
  assert.deepEqual(employees.map((u) => u.email), [world.a.employee]);
  assert.deepEqual(employees.map((u) => u.status), ['active']);

  const b = (await get('/users', tokens.managerB)).json() as UserBody[];
  assert.deepEqual(b.map((u) => u.email).sort(), [world.b.employee, world.b.manager].sort());
});

test('usersList: an employee and an administrator outside any department are refused', async () => {
  for (const token of [tokens.employeeA, tokens.admin]) {
    const res = await get('/users', token);
    assert.equal(res.statusCode, 403);
    assert.equal(res.json().code, 'access.forbidden');
  }
});

let created: { id: string; email: string; password: string };

test('usersCreate: the one-time password is shown once, only its hash is stored, and the person can sign in with it', async () => {
  const email = `created-${randomUUID()}@example.test`;
  const { payload, key } = newEmployee(email, randomUUID());
  const res = await send('POST', '/users', tokens.admin, payload, key);
  assert.equal(res.statusCode, 201);
  const body = res.json() as { user: UserBody & { departmentId: string }; oneTimePassword: string | null };
  assert.equal(typeof body.oneTimePassword, 'string');
  assert.equal(body.user.departmentId, world.a.id);
  assert.equal(body.user.status, 'active');
  assert.ok(!res.body.includes('passwordHash'));
  created = { id: body.user.id, email, password: body.oneTimePassword ?? '' };

  const { eq } = await import('drizzle-orm');
  const [row] = await t.db.select().from(t.schema.users).where(eq(t.schema.users.id, created.id));
  assert.ok(row?.passwordHash && row.passwordHash !== created.password && !row.passwordHash.includes(created.password));
  assert.equal((await login(t, email, created.password)).statusCode, 200);

  // The same key and body: the same person, the password is not shown again.
  const replay = await send('POST', '/users', tokens.admin, payload, key);
  assert.equal(replay.statusCode, 201);
  assert.equal((replay.json() as { user: UserBody }).user.id, created.id);
  assert.equal((replay.json() as { oneTimePassword: null }).oneTimePassword, null);
  const other = await send('POST', '/users', tokens.admin, { ...payload, displayName: 'Another body' }, key);
  assert.equal(other.statusCode, 422);
  assert.equal(other.json().code, 'idempotency.mismatch');
});

test('INV-7: usersCreate is in record_changes with the department, and the history holds no secret', async () => {
  const rows = await history(created.id);
  assert.equal(rows.length, 1, 'the replay recorded nothing more');
  assert.equal(rows[0]?.kind, 'created');
  assert.equal(rows[0]?.departmentId, world.a.id);
  const text = JSON.stringify(rows[0]);
  assert.ok(!text.includes(created.password) && !/scrypt/.test(text));
});

test('usersCreate: a taken email is 409, a second manager 409, a broken shape 422, an unknown department 404', async () => {
  const taken = await send('POST', '/users', tokens.admin, newEmployee(created.email.toUpperCase()).payload);
  assert.equal(taken.statusCode, 409);
  assert.equal(taken.json().code, 'user.email_taken');

  const second = await send('POST', '/users', tokens.admin, {
    email: `m2-${randomUUID()}@example.test`,
    displayName: 'Second manager',
    role: 'manager',
    isAdmin: false,
    departmentId: world.a.id,
  });
  assert.equal(second.statusCode, 409);
  assert.equal(second.json().code, 'user.manager_exists');

  const noTitle = await send('POST', '/users', tokens.admin, { ...newEmployee(`x-${randomUUID()}@example.test`).payload, jobTitleId: null });
  assert.equal(noTitle.statusCode, 422);
  assert.equal(noTitle.json().meta.field, 'jobTitleId');

  const nowhere = await send('POST', '/users', tokens.admin, { ...newEmployee(`y-${randomUUID()}@example.test`).payload, departmentId: randomUUID() });
  assert.equal(nowhere.statusCode, 404);
  assert.equal(nowhere.json().code, 'department.not_found');
});

test('usersCreate: a manager cannot (403), and a job title of another department is not found (INV-1)', async () => {
  const denied = await send('POST', '/users', tokens.managerA, newEmployee(`z-${randomUUID()}@example.test`).payload);
  assert.equal(denied.statusCode, 403);
  const foreignTitle = await send('POST', '/users', tokens.admin, {
    ...newEmployee(`w-${randomUUID()}@example.test`).payload,
    jobTitleId: world.b.jobTitleIds['Аналитик'],
  });
  assert.equal(foreignTitle.statusCode, 404);
  assert.equal(foreignTitle.json().code, 'job_title.not_found');
});

test('INV-5, INV-7: usersUpdate renames under the version; a stale version is 409 with currentVersion and writes nothing', async () => {
  const stale = await send('PATCH', `/users/${created.id}`, tokens.admin, { version: 99, displayName: 'Stale' });
  assert.equal(stale.statusCode, 409);
  assert.equal(stale.json().code, 'user.version_conflict');
  assert.equal(stale.json().meta.currentVersion, 1);

  const ok = await send('PATCH', `/users/${created.id}`, tokens.admin, { version: 1, displayName: 'Renamed Person' });
  assert.equal(ok.statusCode, 200);
  assert.equal((ok.json() as UserBody & { displayName: string }).displayName, 'Renamed Person');
  assert.equal((ok.json() as UserBody).version, 2);

  const again = await send('PATCH', `/users/${created.id}`, tokens.admin, { version: 1, displayName: 'Lost update' });
  assert.equal(again.statusCode, 409);
  assert.equal(again.json().meta.currentVersion, 2);

  const rows = await history(created.id);
  assert.equal(rows.length, 2);
  assert.equal(rows[1]?.kind, 'updated');
  assert.equal(rows[1]?.recordVersion, 2);
  assert.deepEqual(rows[1]?.delta, { displayName: ['Created Person', 'Renamed Person'] });

  const noop = await send('PATCH', `/users/${created.id}`, tokens.admin, { version: 2, displayName: 'Renamed Person' });
  assert.equal(noop.statusCode, 200);
  assert.equal((noop.json() as UserBody).version, 2, 'a no-op patch does not move the version');
  assert.equal((await history(created.id)).length, 2);
});

test('usersUpdate: INV-1 — only an administrator addresses users by id; a manager gets 403, a stranger id 404', async () => {
  const manager = await send('PATCH', `/users/${ids.employeeA}`, tokens.managerA, { version: 1, displayName: 'Nope' });
  assert.equal(manager.statusCode, 403);
  const foreignManager = await send('PATCH', `/users/${ids.employeeA}`, tokens.managerB, { version: 1, displayName: 'Nope' });
  assert.equal(foreignManager.statusCode, 403);
  const unknown = await send('PATCH', `/users/${randomUUID()}`, tokens.admin, { version: 1, displayName: 'Nope' });
  assert.equal(unknown.statusCode, 404);
  assert.equal(unknown.json().code, 'user.not_found');
});

test('05-access §8: a second manager, a transfer between departments and the last administrator are refused', async () => {
  const promote = await send('PATCH', `/users/${created.id}`, tokens.admin, { version: 2, role: 'manager' });
  assert.equal(promote.statusCode, 409);
  assert.equal(promote.json().code, 'user.manager_exists');
  const unchanged = (await get('/users?role=manager', tokens.managerA)).json() as UserBody[];
  assert.deepEqual(unchanged.map((u) => u.email), [world.a.manager]);

  const transfer = await send('PATCH', `/users/${created.id}`, tokens.admin, { version: 2, departmentId: world.b.id });
  assert.equal(transfer.statusCode, 422);
  assert.equal(transfer.json().meta.rule, 'transfer_not_supported');

  const { eq } = await import('drizzle-orm');
  const [admin] = await t.db.select().from(t.schema.users).where(eq(t.schema.users.email, world.admin.email));
  const last = await send('PATCH', `/users/${admin?.id}`, tokens.admin, { version: admin?.version, deactivated: true });
  assert.equal(last.statusCode, 409);
  assert.equal(last.json().code, 'user.last_admin');
});

test('deactivation signs the person out at once, can be undone, and a second administrator may be switched off', async () => {
  const adminId = await addUser(t, { email: 'second-admin@example.test', isAdmin: true });
  const token = await tokenOf(t, 'second-admin@example.test');
  assert.equal((await get('/users/me', token)).statusCode, 200);

  const off = await send('PATCH', `/users/${adminId}`, tokens.admin, { version: 1, deactivated: true });
  assert.equal(off.statusCode, 200);
  assert.equal((off.json() as UserBody).status, 'deactivated');
  assert.notEqual((await get('/users/me', token)).statusCode, 200, 'the old token is dead');
  assert.notEqual((await login(t, 'second-admin@example.test')).statusCode, 200);

  const on = await send('PATCH', `/users/${adminId}`, tokens.admin, { version: 2, deactivated: false });
  assert.equal(on.statusCode, 200);
  assert.equal((on.json() as UserBody).status, 'active');
  assert.notEqual((await get('/users/me', token)).statusCode, 200, 'a revived account does not revive an old token');
  assert.equal((await login(t, 'second-admin@example.test')).statusCode, 200);
});

test('usersPasswordReset: a new password is shown once, the old one and the old session stop working', async () => {
  const token = (await login(t, created.email, created.password)).json().token as string;
  const key = randomUUID();
  const res = await send('POST', `/users/${created.id}/password-reset`, tokens.admin, {}, key);
  assert.equal(res.statusCode, 200);
  const fresh = (res.json() as { oneTimePassword: string }).oneTimePassword;
  assert.equal(typeof fresh, 'string');
  assert.notEqual(fresh, created.password);

  assert.equal((await login(t, created.email, created.password)).statusCode, 401);
  assert.equal((await login(t, created.email, fresh)).statusCode, 200);
  assert.notEqual((await get('/users/me', token)).statusCode, 200);

  const replay = await send('POST', `/users/${created.id}/password-reset`, tokens.admin, {}, key);
  assert.equal(replay.statusCode, 200);
  assert.equal((replay.json() as { oneTimePassword: null }).oneTimePassword, null);
  assert.equal((await login(t, created.email, fresh)).statusCode, 200, 'the replay changed nothing');

  const rows = await history(created.id);
  assert.deepEqual(rows[rows.length - 1]?.delta, { passwordReset: [false, true] });

  assert.equal((await send('POST', `/users/${randomUUID()}/password-reset`, tokens.admin)).statusCode, 404);
  assert.equal((await send('POST', `/users/${created.id}/password-reset`, tokens.managerA)).statusCode, 403);
});

const setTitle = (userId: string, token: string, jobTitleId: string, version: number, query = '') =>
  send('PUT', `/users/${userId}/job-title${query}`, token, { jobTitleId, version });

test('usersJobTitleSet: INV-1 — another department and an unknown id are the same 404; an employee is refused', async () => {
  const dev = world.a.jobTitleIds['Разработчик'] ?? '';
  const foreign = await setTitle(ids.employeeA, tokens.managerB, dev, 1);
  const unknown = await setTitle(randomUUID(), tokens.managerB, dev, 1);
  assert.equal(foreign.statusCode, 404);
  sameAnswer(foreign, unknown);
  assert.equal((await setTitle(ids.employeeA, tokens.employeeA, dev, 1)).statusCode, 403);
  assert.equal((await setTitle(ids.employeeA, tokens.admin, dev, 1)).statusCode, 403);
});

test('usersJobTitleSet: a manager has no title (422), a title of another department is not found (404), a stale version 409', async () => {
  const analyst = world.a.jobTitleIds['Аналитик'] ?? '';
  const manager = await setTitle(ids.managerA, tokens.managerA, analyst, 1);
  assert.equal(manager.statusCode, 422);
  assert.equal(manager.json().code, 'user.not_employee');

  const foreignTitle = await setTitle(ids.employeeA, tokens.managerA, world.b.jobTitleIds['Аналитик'] ?? '', 1);
  assert.equal(foreignTitle.statusCode, 404);
  assert.equal(foreignTitle.json().code, 'job_title.not_found');

  const stale = await setTitle(ids.employeeA, tokens.managerA, analyst, 7);
  assert.equal(stale.statusCode, 409);
  assert.equal(stale.json().code, 'user.version_conflict');
  assert.equal(stale.json().meta.currentVersion, 1);
});

test('Q-K15, INV-7: without an active quarter the title changes at once, with a version and a history row', async () => {
  const analyst = world.a.jobTitleIds['Аналитик'] ?? '';
  const dev = world.a.jobTitleIds['Разработчик'] ?? '';
  const res = await setTitle(ids.employeeA, tokens.managerA, analyst, 1);
  assert.equal(res.statusCode, 200);
  assert.equal((res.json() as UserBody).jobTitleId, analyst);
  assert.equal((res.json() as UserBody).version, 2);

  const rows = await history(ids.employeeA);
  assert.equal(rows.length, 1);
  assert.equal(rows[0]?.kind, 'updated');
  assert.equal(rows[0]?.departmentId, world.a.id);
  assert.deepEqual(rows[0]?.delta, { jobTitleId: [dev, analyst] });

  const same = await setTitle(ids.employeeA, tokens.managerA, analyst, 2);
  assert.equal(same.statusCode, 200);
  assert.equal((same.json() as UserBody).version, 2, 'the same title changes nothing');
  assert.equal((await history(ids.employeeA)).length, 1);
});

test('the participant of the ACTIVE quarter follows the title, in the same transaction; confirmReset is accepted', async () => {
  const quarter = await send('POST', '/periods', tokens.managerA, { year: 2026, quarter: 1 });
  assert.equal(quarter.statusCode, 201);
  const { and, eq } = await import('drizzle-orm');
  const participant = () =>
    t.db
      .select()
      .from(t.schema.periodParticipants)
      .where(and(eq(t.schema.periodParticipants.periodId, quarter.json().id), eq(t.schema.periodParticipants.employeeId, ids.employeeA)));
  const analyst = world.a.jobTitleIds['Аналитик'] ?? '';
  const designer = world.a.jobTitleIds['Дизайнер'] ?? '';
  assert.equal((await participant())[0]?.jobTitleId, analyst);

  const res = await setTitle(ids.employeeA, tokens.managerA, designer, 2, '?confirmReset=true');
  assert.equal(res.statusCode, 200);
  assert.equal((await participant())[0]?.jobTitleId, designer);
  assert.equal((res.json() as UserBody).version, 3);
});
