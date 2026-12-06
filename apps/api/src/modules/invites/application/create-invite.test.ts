import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  allow,
  DEPARTMENT_A,
  DEPARTMENT_B,
  denyAll,
  fixedClock,
  idem,
  memoryIdempotency,
  passthroughTx,
  recordingRecorder,
  viewerIn,
} from '../../../platform/extensions/testing/index.js';
import { INVITE_TTL_MS } from '../domain/invite.js';
import { makeCreateInvite, type CreateInviteDeps } from './create-invite.js';
import { INVITE_MANAGE } from './extensions/actions.js';
import { hashInviteToken } from './invite-token.js';
import { fakeAccounts, invitee, memoryInvites, plainBox, seedInvite, userId } from './invites-fakes.js';

const NOW = new Date('2026-12-01T10:00:00.000Z');
const managerA = viewerIn(DEPARTMENT_A);
const admin = viewerIn(null, { isAdmin: true });
const pending = invitee(5);

function setup(people = [pending], overrides: Partial<CreateInviteDeps> = {}) {
  const invites = memoryInvites();
  const recorder = recordingRecorder();
  const deps: CreateInviteDeps = {
    invites,
    accounts: fakeAccounts(people),
    tokenBox: plainBox,
    checker: allow(INVITE_MANAGE),
    recorder,
    idempotency: memoryIdempotency(),
    runInTx: passthroughTx,
    clock: fixedClock(NOW),
    ...overrides,
  };
  return { create: makeCreateInvite(deps), invites, recorder };
}

test('issues a link: earlier pending ones revoked first, hash and sealed copy stored, 7 days, the invitee\'s department', async () => {
  const { create, invites, recorder } = setup();
  const res = await create(managerA, { userId: pending.id }, idem());
  assert.ok(res.ok);
  const { invite, token } = res.value;
  assert.deepEqual(invites.calls, ['revokePendingOfUser', 'insert']);
  assert.equal(await invites.findByTokenHash(hashInviteToken(token)).then((i) => i?.id), invite.id);
  assert.equal(invite.tokenSealed, plainBox.seal(token));
  assert.notEqual(invite.tokenSealed, null);
  assert.equal(invite.expiresAt.getTime(), NOW.getTime() + INVITE_TTL_MS);
  assert.equal(invite.departmentId, DEPARTMENT_A);
  assert.equal(invite.userId, pending.id);
  assert.equal(invite.grantsAdmin, false);
  assert.equal(invite.createdBy, managerA.id);
  assert.equal(recorder.changes.length, 1);
  assert.equal(recorder.changes[0]?.recordType, 'invite');
  assert.equal(recorder.changes[0]?.kind, 'created');
  const audit = JSON.stringify(recorder.changes);
  assert.ok(!audit.includes(token), 'the token is not in record_changes');
  assert.ok(!audit.includes(hashInviteToken(token)), 'nor its hash');
});

test('a re-issue revokes the previous pending link of the person', async () => {
  const { create, invites } = setup();
  const first = await create(managerA, { userId: pending.id }, idem('key-0000-0001', 'h1'));
  const second = await create(managerA, { userId: pending.id }, idem('key-0000-0002', 'h2'));
  assert.ok(first.ok && second.ok);
  const old = invites.rows.find((r) => r.id === first.value.invite.id);
  assert.ok(old?.revokedAt);
  assert.equal(old?.tokenSealed, null);
  assert.equal(invites.rows.find((r) => r.id === second.value.invite.id)?.revokedAt, null);
});

test('a replay with the same key returns the same link and creates nothing', async () => {
  const { create, invites } = setup();
  const first = await create(managerA, { userId: pending.id }, idem());
  const again = await create(managerA, { userId: pending.id }, idem());
  assert.ok(first.ok && again.ok);
  assert.equal(again.value.invite.id, first.value.invite.id);
  assert.equal(again.value.token, first.value.token);
  assert.equal(invites.rows.length, 1);
});

test('without invite.manage: access.forbidden, nothing written', async () => {
  const { create, invites } = setup([pending], { checker: denyAll });
  const res = await create(managerA, { userId: pending.id }, idem());
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'access.forbidden');
  assert.equal(invites.rows.length, 0);
});

test('a person of another department, an unknown id and an administrator are the same user.not_found', async () => {
  const foreign = invitee(6, { departmentId: DEPARTMENT_B });
  const otherAdmin = invitee(7, { isAdmin: true, departmentId: null });
  const { create, invites } = setup([pending, foreign, otherAdmin]);
  for (const id of [foreign.id, userId(99), otherAdmin.id]) {
    const res = await create(managerA, { userId: id }, idem(`key-${id}`, id));
    assert.ok(!res.ok);
    assert.equal(res.error.code, 'user.not_found');
    assert.equal(res.error.kind, 'NotFound');
  }
  assert.equal(invites.rows.length, 0);
});

test('an administrator outside any department invites a person of any department', async () => {
  const foreign = invitee(6, { departmentId: DEPARTMENT_B });
  const { create } = setup([foreign]);
  const res = await create(admin, { userId: foreign.id }, idem());
  assert.ok(res.ok);
  assert.equal(res.value.invite.departmentId, DEPARTMENT_B);
});

test('a person who already has a password, or is deactivated, is invite.user_active', async () => {
  const signedIn = invitee(6, { hasPassword: true });
  const off = invitee(7, { active: false });
  const { create, invites } = setup([signedIn, off]);
  for (const id of [signedIn.id, off.id]) {
    const res = await create(managerA, { userId: id }, idem(`key-${id}`, id));
    assert.ok(!res.ok);
    assert.equal(res.error.code, 'invite.user_active');
    assert.equal(res.error.kind, 'Conflict');
  }
  assert.equal(invites.rows.length, 0);
});

test('the replayed link that was meanwhile revoked is invite.invalid, not a new token', async () => {
  const { create, invites } = setup();
  const first = await create(managerA, { userId: pending.id }, idem());
  assert.ok(first.ok);
  await invites.markRevoked(first.value.invite.id, NOW);
  const again = await create(managerA, { userId: pending.id }, idem());
  assert.ok(!again.ok);
  assert.equal(again.error.code, 'invite.invalid');
});

test('seedInvite helper keeps the fake honest', async () => {
  const invites = memoryInvites();
  const row = await seedInvite(invites, {
    tokenHash: 'h',
    tokenSealed: null,
    userId: pending.id,
    departmentId: DEPARTMENT_A,
    grantsAdmin: false,
    createdBy: null,
    createdAt: NOW,
    expiresAt: NOW,
    revokedAt: NOW,
  });
  assert.ok(row.revokedAt);
  assert.deepEqual(invites.calls, []);
});
