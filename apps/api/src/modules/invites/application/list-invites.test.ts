import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SecretBox } from '../../../platform/auth/secret-box.js';
import { allow, DEPARTMENT_A, DEPARTMENT_B, denyAll, fixedClock, viewerIn } from '../../../platform/extensions/testing/index.js';
import type { DepartmentId } from '../../../shared/ids/index.js';
import { INVITE_MANAGE } from './extensions/actions.js';
import { invitee, fakeAccounts, memoryInvites, plainBox, seedInvite, type MemoryInvites } from './invites-fakes.js';
import { makeListInvites, type ListInvitesDeps } from './list-invites.js';

const NOW = new Date('2026-12-01T10:00:00.000Z');
const LATER = new Date('2026-12-08T10:00:00.000Z');
const managerA = viewerIn(DEPARTMENT_A, { id: invitee(1).id });
const admin = viewerIn(null, { isAdmin: true });
const author = invitee(1, { displayName: 'Manager A', hasPassword: true });
const person = invitee(5);
const personB = invitee(6, { departmentId: DEPARTMENT_B });

const draft = (userId = person.id, departmentId: DepartmentId | null = DEPARTMENT_A, patch: Record<string, unknown> = {}) => ({
  tokenHash: `hash-${userId}-${String(patch['grantsAdmin'] ?? false)}`,
  tokenSealed: plainBox.seal(`token-${userId}`),
  userId,
  departmentId,
  grantsAdmin: false,
  createdBy: author.id,
  createdAt: NOW,
  expiresAt: LATER,
  ...patch,
});

async function setup(seed: (invites: MemoryInvites) => Promise<void>, overrides: Partial<ListInvitesDeps> = {}) {
  const invites = memoryInvites();
  await seed(invites);
  const deps: ListInvitesDeps = {
    invites,
    accounts: fakeAccounts([author, person, personB]),
    tokenBox: plainBox,
    checker: allow(INVITE_MANAGE),
    clock: fixedClock(NOW),
    ...overrides,
  };
  return { list: makeListInvites(deps), invites };
}

test('pending invitations of the viewer\'s department, with the invitee, the author and the link', async () => {
  const { list, invites } = await setup(async (i) => {
    await seedInvite(i, draft());
    await seedInvite(i, draft(personB.id, DEPARTMENT_B));
  });
  const res = await list(managerA, {});
  assert.ok(res.ok);
  assert.deepEqual(invites.calls, [`listPending:${DEPARTMENT_A}`]);
  assert.equal(res.value.length, 1);
  const [item] = res.value;
  assert.equal(item?.invite.userId, person.id);
  assert.deepEqual(item?.invitee, { email: person.email, displayName: person.displayName });
  assert.equal(item?.createdByName, 'Manager A');
  assert.equal(item?.token, `token-${person.id}`);
});

test('a manager\'s departmentId is ignored: still their own department (INV-1)', async () => {
  const { list, invites } = await setup(async (i) => void (await seedInvite(i, draft(personB.id, DEPARTMENT_B))));
  const res = await list(managerA, { departmentId: DEPARTMENT_B });
  assert.ok(res.ok);
  assert.deepEqual(res.value, []);
  assert.deepEqual(invites.calls, [`listPending:${DEPARTMENT_A}`]);
});

test('an administrator names the department', async () => {
  const { list } = await setup(async (i) => void (await seedInvite(i, draft(personB.id, DEPARTMENT_B))));
  const res = await list(admin, { departmentId: DEPARTMENT_B });
  assert.ok(res.ok);
  assert.equal(res.value[0]?.invite.userId, personB.id);
});

test('an administrator outside any department without departmentId: validation.invalid', async () => {
  const { list } = await setup(async () => undefined);
  const res = await list(admin, {});
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'validation.invalid');
  assert.deepEqual(res.error.context, { field: 'departmentId' });
});

test('an administrator\'s invitation never shows its link', async () => {
  const { list } = await setup(async (i) => void (await seedInvite(i, draft(person.id, DEPARTMENT_A, { grantsAdmin: true }))));
  const res = await list(managerA, {});
  assert.ok(res.ok);
  assert.equal(res.value[0]?.token, null);
});

test('a copy that no longer opens (the secret was changed) is token: null, not an error', async () => {
  const brokenBox: SecretBox = { seal: plainBox.seal, open: () => null };
  const { list } = await setup(async (i) => void (await seedInvite(i, draft())), { tokenBox: brokenBox });
  const res = await list(managerA, {});
  assert.ok(res.ok);
  assert.equal(res.value[0]?.token, null);
});

test('an author who is gone is createdByName: null', async () => {
  const { list } = await setup(async (i) => void (await seedInvite(i, draft(person.id, DEPARTMENT_A, { createdBy: null }))));
  const res = await list(managerA, {});
  assert.ok(res.ok);
  assert.equal(res.value[0]?.createdByName, null);
});

test('without invite.manage: access.forbidden', async () => {
  const { list } = await setup(async () => undefined, { checker: denyAll });
  const res = await list(managerA, {});
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'access.forbidden');
});
