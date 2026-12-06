import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  allow,
  DEPARTMENT_A,
  DEPARTMENT_B,
  denyAll,
  fixedClock,
  passthroughTx,
  recordingRecorder,
  viewerIn,
} from '../../../platform/extensions/testing/index.js';
import type { DepartmentId } from '../../../shared/ids/index.js';
import { INVITE_MANAGE } from './extensions/actions.js';
import { invitee, memoryInvites, plainBox, seedInvite } from './invites-fakes.js';
import { makeRevokeInvite, type RevokeInviteDeps } from './revoke-invite.js';

const NOW = new Date('2026-12-01T10:00:00.000Z');
const LATER = new Date('2026-12-08T10:00:00.000Z');
const managerA = viewerIn(DEPARTMENT_A);
const admin = viewerIn(null, { isAdmin: true });
const person = invitee(5);

const draft = (departmentId: DepartmentId | null = DEPARTMENT_A, patch: Record<string, unknown> = {}) => ({
  tokenHash: `hash-${String(departmentId)}-${JSON.stringify(patch)}`,
  tokenSealed: plainBox.seal('secret-token'),
  userId: person.id,
  departmentId,
  grantsAdmin: false,
  createdBy: managerA.id,
  createdAt: NOW,
  expiresAt: LATER,
  ...patch,
});

function setup(overrides: Partial<RevokeInviteDeps> = {}) {
  const invites = memoryInvites();
  const recorder = recordingRecorder();
  const deps: RevokeInviteDeps = {
    invites,
    checker: allow(INVITE_MANAGE),
    recorder,
    runInTx: passthroughTx,
    clock: fixedClock(NOW),
    ...overrides,
  };
  return { revoke: makeRevokeInvite(deps), invites, recorder };
}

test('revokes a pending invitation of the viewer\'s department: revoked_at set, the sealed copy wiped, recorded', async () => {
  const { revoke, invites, recorder } = setup();
  const row = await seedInvite(invites, draft());
  const res = await revoke(managerA, row.id);
  assert.ok(res.ok);
  assert.deepEqual(invites.calls, ['markRevoked']);
  const after = invites.rows.find((r) => r.id === row.id);
  assert.equal(after?.revokedAt?.getTime(), NOW.getTime());
  assert.equal(after?.tokenSealed, null);
  assert.equal(recorder.changes[0]?.recordType, 'invite');
  assert.equal(recorder.changes[0]?.recordId, row.id);
  assert.ok(!JSON.stringify(recorder.changes).includes('secret-token'));
});

test('an administrator outside any department revokes in any department', async () => {
  const { revoke, invites } = setup();
  const row = await seedInvite(invites, draft(DEPARTMENT_B));
  assert.ok((await revoke(admin, row.id)).ok);
});

test('another department, unknown, used, revoked and expired are the same invite.invalid', async () => {
  const { revoke, invites, recorder } = setup();
  const foreign = await seedInvite(invites, draft(DEPARTMENT_B));
  const used = await seedInvite(invites, draft(DEPARTMENT_A, { usedAt: NOW }));
  const revoked = await seedInvite(invites, draft(DEPARTMENT_A, { revokedAt: NOW }));
  const expired = await seedInvite(invites, draft(DEPARTMENT_A, { expiresAt: NOW }));
  for (const id of [foreign.id, 'no-such-invite', used.id, revoked.id, expired.id]) {
    const res = await revoke(managerA, id);
    assert.ok(!res.ok, id);
    assert.equal(res.error.code, 'invite.invalid');
  }
  assert.deepEqual(invites.calls, []);
  assert.equal(recorder.changes.length, 0);
});

test('without invite.manage: access.forbidden', async () => {
  const { revoke, invites } = setup({ checker: denyAll });
  const row = await seedInvite(invites, draft());
  const res = await revoke(managerA, row.id);
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'access.forbidden');
});
