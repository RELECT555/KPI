import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { as, startTestApp, type TestApp } from './app.js';

// `invite-admin` end to end: the first administrator is made without a password,
// the link is checked and accepted over HTTP, and the new account has only the
// administrator actions (05-access §6).
let t: TestApp;
before(async () => {
  t = await startTestApp();
});
after(async () => {
  await t?.stop();
});

async function issue(email: string) {
  const { DrizzleInviteRepository, makeIssueAdminInvite } = await import('../../src/modules/invites/invites-module.js');
  const { DrizzleAdminProvisioning } = await import('../../src/modules/users/users-module.js');
  const { systemClock } = await import('../../src/platform/clock/index.js');
  const { withUnitOfWork } = await import('../../src/platform/unit-of-work/index.js');
  return makeIssueAdminInvite({ invites: new DrizzleInviteRepository(), admins: new DrizzleAdminProvisioning(), runInTx: withUnitOfWork, clock: systemClock })({
    email,
    displayName: 'First Admin',
  });
}

const check = (token: string) => t.app.inject({ method: 'POST', url: '/auth/invite/check', payload: { token } });

test('issue → check → accept → login; accessMe shows administrator actions only; a re-run after that is refused', async () => {
  const first = await issue('First.Admin@Example.test');
  assert.ok(first.ok);
  if (!first.ok) return;
  const second = await issue('first.admin@example.test');
  assert.ok(second.ok);
  if (!second.ok) return;
  assert.equal((await check(first.value.token)).statusCode, 404, 'the earlier link is revoked');
  assert.equal((await check(second.value.token)).statusCode, 200);

  const accepted = await t.app.inject({ method: 'POST', url: '/auth/invite/accept', payload: { token: second.value.token, password: 'admin-password-1' } });
  assert.equal(accepted.statusCode, 200, accepted.body);
  const login = await t.app.inject({ method: 'POST', url: '/auth/login', payload: { email: 'first.admin@example.test', password: 'admin-password-1' } });
  assert.equal(login.statusCode, 200, login.body);

  const { token } = accepted.json() as { token: string };
  const access = await t.app.inject({ method: 'GET', url: '/access/me', headers: as(token) });
  assert.equal(access.statusCode, 200);
  assert.deepEqual((access.json() as { actions: string[] }).actions, ['directory.manage', 'directory.read', 'invite.manage', 'team.member.add', 'team.member.remove', 'user.manage']);
  const me = await t.app.inject({ method: 'GET', url: '/users/me', headers: as(token) });
  assert.equal((me.json() as { departmentId: unknown }).departmentId, null);

  const again = await issue('first.admin@example.test');
  assert.ok(!again.ok);
  if (!again.ok) assert.equal(again.error.code, 'invite.user_active');
});
