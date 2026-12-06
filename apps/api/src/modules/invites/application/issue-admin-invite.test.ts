import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fixedClock, passthroughTx } from '../../../platform/extensions/testing/index.js';
import type { Tx } from '../../../platform/unit-of-work/index.js';
import type { AdminProvisioning } from '../../users/ports/index.js';
import { hashInviteToken } from './invite-token.js';
import { memoryInvites, userId } from './invites-fakes.js';
import { makeIssueAdminInvite } from './issue-admin-invite.js';

const NOW = new Date('2026-12-01T10:00:00.000Z');

function setup(existing?: { hasPassword: boolean; isAdmin: boolean }) {
  const invites = memoryInvites();
  const ensured: { email: string; displayName: string }[] = [];
  const admins: AdminProvisioning = {
    async ensurePendingAdminInTx(_tx: Tx, input) {
      ensured.push(input);
      return { id: userId(9), hasPassword: existing?.hasPassword ?? false, isAdmin: existing?.isAdmin ?? true };
    },
  };
  const issue = makeIssueAdminInvite({ invites, admins, runInTx: passthroughTx, clock: fixedClock(NOW) });
  return { invites, ensured, issue };
}

test('a new e-mail: a link without author that grants admin, nothing sealed', async () => {
  const { invites, ensured, issue } = setup();
  const r = await issue({ email: 'Admin@Example.TEST', displayName: 'Admin' });
  assert.equal(r.ok, true);
  assert.deepEqual(ensured, [{ email: 'admin@example.test', displayName: 'Admin' }]);
  const [row] = invites.rows;
  assert.equal(row?.createdBy, null);
  assert.equal(row?.grantsAdmin, true);
  assert.equal(row?.tokenSealed, null);
  assert.equal(row?.departmentId, null);
  assert.equal(row?.userId, userId(9));
  if (r.ok) {
    assert.equal(r.value.expiresAt.getTime(), NOW.getTime() + 7 * 24 * 3600 * 1000);
    assert.equal((await invites.findByTokenHash(hashInviteToken(r.value.token)))?.id, row?.id);
  }
});

test('a re-run revokes the earlier pending links and issues a new one', async () => {
  const { invites, issue } = setup();
  await issue({ email: 'a@example.test', displayName: 'A' });
  await issue({ email: 'a@example.test', displayName: 'A' });
  assert.equal(invites.rows.length, 2);
  assert.notEqual(invites.rows[0]?.revokedAt, null);
  assert.equal(invites.rows[1]?.revokedAt, null);
});

test('an account that already has a password: invite.user_active, no link', async () => {
  const { invites, issue } = setup({ hasPassword: true, isAdmin: true });
  const r = await issue({ email: 'a@example.test', displayName: 'A' });
  assert.equal(r.ok, false);
  if (!r.ok) assert.equal(r.error.code, 'invite.user_active');
  assert.equal(invites.rows.length, 0);
});

test('an existing account that is not an administrator: conflict, no link', async () => {
  const { invites, issue } = setup({ hasPassword: false, isAdmin: false });
  const r = await issue({ email: 'a@example.test', displayName: 'A' });
  assert.equal(r.ok, false);
  if (!r.ok) assert.equal(r.error.code, 'invite.user_not_admin');
  assert.equal(invites.rows.length, 0);
});
