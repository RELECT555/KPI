import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { as, buildWorld, login, startTestApp, tokenOf, withKey, type TestApp, type World } from './app.js';

// The invitation flow on a real database, through HTTP: a person added without a
// password gets a link, checks it, chooses a password and is signed in. Every
// unusable link answers byte for byte like a made-up one (INV-5); of two parallel
// acceptances exactly one wins (row lock); the public routes are limited per address.
const INVITE_MAX = 60;
process.env['AUTH_INVITE_MAX_PER_IP'] = String(INVITE_MAX);

let t: TestApp;
let world: World;
let managerA: string;
let managerB: string;
let admin: string;

before(async () => {
  t = await startTestApp();
  world = await buildWorld(t);
  managerA = await tokenOf(t, world.a.manager);
  managerB = await tokenOf(t, world.b.manager);
  admin = await tokenOf(t, world.admin.email);
});

after(async () => {
  await t?.stop();
});

const PASSWORD = 'invited-password-1';

/** A pending person straight into the table: `teamMemberAdd` needs Azure, this test does not. */
async function addPending(email: string, departmentId: string | null = world.a.id, isAdmin = false): Promise<string> {
  const id = randomUUID();
  await t.db.insert(t.schema.users).values({
    id,
    email,
    displayName: `Pending ${email}`,
    role: 'employee',
    isAdmin,
    departmentId,
    // An employee of a department has a job title (users_shape_check).
    jobTitleId: [world.a, world.b].find((d) => d.id === departmentId)?.jobTitleIds['Разработчик'] ?? null,
    passwordHash: null,
  });
  return id;
}

const createInvite = (token: string, userId: string, key: string = randomUUID()) =>
  t.app.inject({ method: 'POST', url: '/invites', headers: withKey(token, key), payload: { userId } });
const check = (token: string) => t.app.inject({ method: 'POST', url: '/auth/invite/check', payload: { token } });
const accept = (token: string, password = PASSWORD) =>
  t.app.inject({ method: 'POST', url: '/auth/invite/accept', payload: { token, password } });

/** The error body without the one field that differs per request. */
function bodyOf(res: { body: string }): string {
  const parsed = JSON.parse(res.body) as { meta?: Record<string, unknown> };
  if (parsed.meta) delete parsed.meta['requestId'];
  return JSON.stringify(parsed);
}

let invalidBody = '';

test('a made-up token: 404 invite.invalid on check and accept', async () => {
  const checked = await check('made-up-token-0000000000000000000000000000');
  const accepted = await accept('made-up-token-0000000000000000000000000000');
  assert.equal(checked.statusCode, 404);
  assert.equal(accepted.statusCode, 404);
  assert.equal(checked.json().code, 'invite.invalid');
  invalidBody = bodyOf(accepted);
  assert.equal(bodyOf(checked), invalidBody);
});

test('create → check → accept signs the person in; the password then works for login', async () => {
  const email = 'flow@example.test';
  const userId = await addPending(email);

  const created = await createInvite(managerA, userId);
  assert.equal(created.statusCode, 201, created.body);
  const { id, token, expiresAt } = created.json() as { id: string; token: string; expiresAt: string };
  assert.match(token, /^[A-Za-z0-9_-]{43}$/);
  assert.ok(id && expiresAt);

  const checked = await check(token);
  assert.equal(checked.statusCode, 200, checked.body);
  assert.deepEqual(checked.json(), { email, displayName: `Pending ${email}`, expiresAt });

  const accepted = await accept(token);
  assert.equal(accepted.statusCode, 200, accepted.body);
  const session = accepted.json() as { token: string };
  const me = await t.app.inject({ method: 'GET', url: '/users/me', headers: as(session.token) });
  assert.equal(me.statusCode, 200);
  assert.equal(me.json().email, email);

  assert.equal((await login(t, email, PASSWORD)).statusCode, 200);

  // Spent: the same answer as a made-up token, byte for byte.
  const again = await accept(token);
  assert.equal(again.statusCode, 404);
  assert.equal(bodyOf(again), invalidBody);
  assert.equal(bodyOf(await check(token)), invalidBody);

  // The token is nowhere in the history.
  const history = await t.db.select().from(t.schema.recordChanges);
  assert.ok(!JSON.stringify(history).includes(token));
});

test('two parallel accepts of one link: exactly one 200, the other 404 invite.invalid', async () => {
  const userId = await addPending('race@example.test');
  const { token } = (await createInvite(managerA, userId)).json() as { token: string };
  const results = await Promise.all([accept(token, 'first-password-1'), accept(token, 'second-password-2')]);
  assert.deepEqual(results.map((r) => r.statusCode).sort(), [200, 404]);
  const lost = results.find((r) => r.statusCode === 404);
  assert.ok(lost);
  assert.equal(bodyOf(lost), invalidBody);
});

test('a replay of invitesCreate with the same key returns the same link', async () => {
  const userId = await addPending('replay@example.test');
  const key = randomUUID();
  const first = await createInvite(managerA, userId, key);
  const again = await createInvite(managerA, userId, key);
  assert.equal(first.statusCode, 201);
  assert.equal(again.statusCode, 201);
  assert.deepEqual(again.json(), first.json());
});

test('list shows the link of the department; revoke makes it invite.invalid; the person stays pending', async () => {
  const userId = await addPending('revoke@example.test');
  const { id, token } = (await createInvite(managerA, userId)).json() as { id: string; token: string };

  const listed = await t.app.inject({ method: 'GET', url: '/invites', headers: as(managerA) });
  assert.equal(listed.statusCode, 200);
  const item = (listed.json() as { id: string; token: string | null; email: string }[]).find((i) => i.id === id);
  assert.equal(item?.token, token);
  assert.equal(item?.email, 'revoke@example.test');

  // INV-1: another department sees nothing and cannot revoke.
  const foreignList = await t.app.inject({ method: 'GET', url: '/invites', headers: as(managerB) });
  assert.ok(!(foreignList.json() as { id: string }[]).some((i) => i.id === id));
  const foreignRevoke = await t.app.inject({ method: 'DELETE', url: `/invites/${id}`, headers: as(managerB) });
  assert.equal(foreignRevoke.statusCode, 404);

  const revoked = await t.app.inject({ method: 'DELETE', url: `/invites/${id}`, headers: as(managerA) });
  assert.equal(revoked.statusCode, 204);
  assert.equal(bodyOf(await check(token)), invalidBody);
  const twice = await t.app.inject({ method: 'DELETE', url: `/invites/${id}`, headers: as(managerA) });
  assert.equal(twice.statusCode, 404);
  assert.equal(twice.json().code, 'invite.invalid');

  // Re-issue works: the person is still waiting.
  assert.equal((await createInvite(managerA, userId)).statusCode, 201);
});

test('a re-issue revokes the previous link', async () => {
  const userId = await addPending('reissue@example.test');
  const first = (await createInvite(managerA, userId)).json() as { id: string; token: string };
  const second = (await createInvite(managerA, userId)).json() as { id: string; token: string };
  assert.equal(bodyOf(await check(first.token)), invalidBody);
  assert.equal((await check(second.token)).statusCode, 200);
  const listed = (await t.app.inject({ method: 'GET', url: '/invites', headers: as(managerA) })).json() as { id: string }[];
  assert.ok(!listed.some((i) => i.id === first.id));
  assert.ok(listed.some((i) => i.id === second.id));
});

test('an administrator lists a named department; without departmentId it is 422', async () => {
  const userId = await addPending('adminlist@example.test');
  const { id } = (await createInvite(admin, userId)).json() as { id: string };
  const named = await t.app.inject({ method: 'GET', url: `/invites?departmentId=${world.a.id}`, headers: as(admin) });
  assert.ok((named.json() as { id: string }[]).some((i) => i.id === id));
  const unnamed = await t.app.inject({ method: 'GET', url: '/invites', headers: as(admin) });
  assert.equal(unnamed.statusCode, 422);
  assert.equal(unnamed.json().code, 'validation.invalid');
});

test('create: another department and an unknown id are 404 user.not_found; a person with a password is 409', async () => {
  const foreign = await addPending('foreign@example.test', world.b.id);
  const foreignRes = await createInvite(managerA, foreign);
  const unknownRes = await createInvite(managerA, randomUUID());
  assert.equal(foreignRes.statusCode, 404);
  assert.equal(unknownRes.statusCode, 404);
  assert.equal(bodyOf(foreignRes), bodyOf(unknownRes));
  assert.equal(foreignRes.json().code, 'user.not_found');

  const employee = await idOf(world.a.employee);
  assert.ok(employee);
  const active = await createInvite(managerA, employee);
  assert.equal(active.statusCode, 409);
  assert.equal(active.json().code, 'invite.user_active');
});

test('the author deactivated after issuing: the link answers as a made-up token', async () => {
  const userId = await addPending('author-gone@example.test', world.b.id);
  const { token } = (await createInvite(managerB, userId)).json() as { token: string };
  assert.equal((await check(token)).statusCode, 200);
  const { eq } = await import('drizzle-orm');
  await t.db.update(t.schema.users).set({ deactivatedAt: new Date() }).where(eq(t.schema.users.email, world.b.manager));
  assert.equal(bodyOf(await check(token)), invalidBody);
  assert.equal(bodyOf(await accept(token)), invalidBody);
});

test('an administrator\'s invitation keeps no sealed copy: its link is never shown again', async () => {
  const { hashInviteToken, newInviteToken } = await import('../../src/modules/invites/invites-module.js');
  const userId = await addPending('new-admin@example.test', null, true);
  const token = newInviteToken();
  await t.db.insert(t.schema.invites).values({
    tokenHash: hashInviteToken(token),
    tokenSealed: null,
    userId,
    departmentId: null,
    grantsAdmin: true,
    createdBy: null,
    expiresAt: new Date(Date.parse('2099-01-01T00:00:00Z')),
  });
  // Not listed anywhere, and `invitesCreate` cannot make one: an administrator is user.not_found.
  assert.equal((await createInvite(admin, userId)).statusCode, 404);
  const [row] = await t.db.select().from(t.schema.invites).where((await import('drizzle-orm')).eq(t.schema.invites.userId, userId));
  assert.equal(row?.tokenSealed, null);
  // It still works once, by the printed link.
  assert.equal((await check(token)).statusCode, 200);
  assert.equal((await accept(token)).statusCode, 200);
});

test('429 auth.rate_limited from the public routes after the per-address limit', async () => {
  let limited: { statusCode: number; body: string } | undefined;
  for (let i = 0; i <= INVITE_MAX; i++) {
    const res = await check(`made-up-${i}`);
    if (res.statusCode === 429) {
      limited = res;
      break;
    }
  }
  assert.ok(limited, 'no 429 within the limit + 1 attempts');
  assert.equal(JSON.parse(limited.body).code, 'auth.rate_limited');
});

async function idOf(email: string): Promise<string | undefined> {
  const { eq } = await import('drizzle-orm');
  const [row] = await t.db.select({ id: t.schema.users.id }).from(t.schema.users).where(eq(t.schema.users.email, email));
  return row?.id;
}
