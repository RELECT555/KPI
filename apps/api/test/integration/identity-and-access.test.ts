import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { addUser, as, buildWorld, login, startTestApp, tokenOf, type TestApp, type World } from './app.js';

// Phase 2 on a real database: sign-in, sessions, `usersMe`, `accessMe`.
let t: TestApp;
let world: World;

before(async () => {
  t = await startTestApp();
  world = await buildWorld(t);
  await addUser(t, { email: 'gone@example.test', role: 'employee', departmentId: world.a.id, jobTitleId: world.a.jobTitleIds['Аналитик'] ?? null, deactivated: true });
});

after(async () => {
  await t?.stop();
});

test('sign-in: the right password gives a token; a wrong password and an unknown email are the SAME 401', async () => {
  const ok = await login(t, world.a.employee.toUpperCase());
  assert.equal(ok.statusCode, 200);
  assert.equal((ok.json() as { token: string }).token.split('.').length, 3);

  const wrong = await login(t, world.a.employee, 'nope');
  const unknown = await login(t, 'nobody@example.test');
  assert.equal(wrong.statusCode, 401);
  assert.equal(unknown.statusCode, 401);
  assert.equal(wrong.json().code, 'auth.invalid_credentials');
  const envelope = (r: typeof wrong) => ({ ...(r.json() as Record<string, unknown>), meta: {} });
  assert.deepEqual(envelope(wrong), envelope(unknown));
});

test('sign-in is throttled per email: the next attempt is 429 with Retry-After', async () => {
  const email = 'throttled@example.test';
  for (let i = 0; i < 30; i++) assert.equal((await login(t, email, 'x')).statusCode, 401);
  const blocked = await login(t, email, 'x');
  assert.equal(blocked.statusCode, 429);
  assert.equal(blocked.json().code, 'auth.rate_limited');
  assert.ok(Number(blocked.headers['retry-after']) > 0);
});

test('a deactivated account cannot sign in: 403 auth.account_disabled', async () => {
  const res = await login(t, 'gone@example.test');
  assert.equal(res.statusCode, 403);
  assert.equal(res.json().code, 'auth.account_disabled');
});

test('usersMe: an employee sees their department and job title, no period yet', async () => {
  const res = await t.app.inject({ method: 'GET', url: '/users/me', headers: as(await tokenOf(t, world.a.employee)) });
  assert.equal(res.statusCode, 200);
  const me = res.json();
  assert.equal(me.role, 'employee');
  assert.equal(me.isAdmin, false);
  assert.equal(me.departmentId, world.a.id);
  assert.equal(me.department.name, 'Dept A');
  assert.equal(me.jobTitle.name, 'Разработчик');
  assert.equal(me.currentPeriod, null);
});

test('usersMe: an administrator outside any department has null department and title', async () => {
  const res = await t.app.inject({ method: 'GET', url: '/users/me', headers: as(await tokenOf(t, world.admin.email)) });
  assert.equal(res.statusCode, 200);
  const me = res.json();
  assert.equal(me.isAdmin, true);
  assert.equal(me.departmentId, null);
  assert.equal(me.department, null);
  assert.equal(me.jobTitle, null);
});

test('accessMe: the actions follow the role matrix; the administrator outside a department has only his own', async () => {
  const actionsOf = async (email: string): Promise<string[]> => {
    const res = await t.app.inject({ method: 'GET', url: '/access/me', headers: as(await tokenOf(t, email)) });
    assert.equal(res.statusCode, 200);
    return (res.json() as { actions: string[] }).actions;
  };
  const employee = await actionsOf(world.a.employee);
  const manager = await actionsOf(world.a.manager);
  const admin = await actionsOf(world.admin.email);
  assert.deepEqual(employee, ['directory.read', 'period.read', 'results.read.own', 'review.self.write']);
  assert.deepEqual(manager, [
    'directory.manage',
    'directory.read',
    'invite.manage',
    'metric.manage',
    'period.create',
    'period.publish',
    'period.read',
    'results.export',
    'results.read.department',
    'review.return',
    'review.score',
    'team.member.add',
    'team.member.remove',
    'user.job_title.change',
  ]);
  assert.deepEqual(admin, ['directory.manage', 'directory.read', 'invite.manage', 'team.member.add', 'team.member.remove', 'user.manage']);
});

test('INV-9 / epoch: "sign out everywhere" makes every issued token stop working at once', async () => {
  const token = await tokenOf(t, world.b.employee);
  const other = await tokenOf(t, world.b.employee);
  assert.equal((await t.app.inject({ method: 'GET', url: '/users/me', headers: as(token) })).statusCode, 200);

  const out = await t.app.inject({ method: 'POST', url: '/auth/logout?all=true', headers: as(token) });
  assert.equal(out.statusCode, 204);

  for (const stale of [token, other]) {
    const res = await t.app.inject({ method: 'GET', url: '/users/me', headers: as(stale) });
    assert.equal(res.statusCode, 401);
    assert.equal(res.json().code, 'auth.required');
  }
  // A new sign-in works and carries the new epoch.
  assert.equal((await t.app.inject({ method: 'GET', url: '/users/me', headers: as(await tokenOf(t, world.b.employee)) })).statusCode, 200);
});

test('a plain logout keeps other sessions alive (the token is stateless)', async () => {
  const token = await tokenOf(t, world.a.manager);
  assert.equal((await t.app.inject({ method: 'POST', url: '/auth/logout', headers: as(token) })).statusCode, 204);
  assert.equal((await t.app.inject({ method: 'GET', url: '/users/me', headers: as(token) })).statusCode, 200);
});

test('a token of a user deactivated afterwards stops working immediately (403 auth.account_disabled)', async () => {
  const email = 'soon-gone@example.test';
  await addUser(t, { email, role: 'employee', departmentId: world.a.id, jobTitleId: world.a.jobTitleIds['Дизайнер'] ?? null });
  const token = await tokenOf(t, email);
  const { eq } = await import('drizzle-orm');
  await t.db.update(t.schema.users).set({ deactivatedAt: new Date() }).where(eq(t.schema.users.email, email));
  const res = await t.app.inject({ method: 'GET', url: '/users/me', headers: as(token) });
  assert.equal(res.statusCode, 403);
  assert.equal(res.json().code, 'auth.account_disabled');
});
