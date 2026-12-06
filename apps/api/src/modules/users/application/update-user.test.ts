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
import { USER_MANAGE } from '../../departments/ports/index.js';
import type { User } from '../domain/user.js';
import type { AccountUpdate, AccountWrite } from './ports.js';
import { employee, fakeAccountRepository, jobTitleId, manager, userId } from './repository-fake.js';
import { makeUpdateUser, type UpdateUserDeps } from './update-user.js';

const viewer = viewerIn(null, { isAdmin: true });

function setup(target: User | null, overrides: Partial<UpdateUserDeps> = {}, others: { admins?: string[]; outcome?: AccountUpdate } = {}) {
  const writes: Array<{ expectedVersion: number; write: AccountWrite }> = [];
  const recorder = recordingRecorder();
  const deps: UpdateUserDeps = {
    accounts: fakeAccountRepository({
      lockAnyDepartment: async () => target,
      lockActiveAdmins: async () => (others.admins ?? []).map((_, i) => userId(900 + i)),
      update: async (id, expectedVersion, write) => {
        writes.push({ expectedVersion, write });
        return others.outcome ?? { kind: 'updated', user: { ...(target as User), id, displayName: write.displayName, version: expectedVersion + 1 } };
      },
    }),
    departments: { find: async (id) => ({ id, name: 'Demo' }) },
    jobTitles: { find: async (d, id) => ({ id, departmentId: d, name: 'T' }) },
    checker: allow(USER_MANAGE),
    recorder,
    runInTx: passthroughTx,
    clock: fixedClock(),
    ...overrides,
  };
  return { update: makeUpdateUser(deps), writes, recorder };
}

test('INV-5, INV-7: renames, writes under the expected version and records only the changed field', async () => {
  const { update, writes, recorder } = setup(employee(1));
  const res = await update(viewer, userId(1), { version: 1, displayName: '  Renamed ' });
  assert.ok(res.ok);
  assert.equal(res.value.displayName, 'Renamed');
  assert.equal(writes[0]?.expectedVersion, 1);
  assert.deepEqual(recorder.changes[0]?.delta, { displayName: ['Employee 1', 'Renamed'] });
  assert.equal(recorder.changes[0]?.recordVersion, 2);
});

test('INV-5: a stale version is user.version_conflict with currentVersion, nothing is written', async () => {
  const { update, writes, recorder } = setup(employee(1, { version: 4 }));
  const res = await update(viewer, userId(1), { version: 3, displayName: 'X' });
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'user.version_conflict');
  assert.deepEqual(res.error.context, { currentVersion: 4 });
  assert.equal(writes.length, 0);
  assert.equal(recorder.changes.length, 0);
});

test('the version can also go stale between the read and the write', async () => {
  const { update } = setup(employee(1), {}, { outcome: { kind: 'stale', currentVersion: 5 } });
  const res = await update(viewer, userId(1), { version: 1, displayName: 'X' });
  assert.ok(!res.ok);
  assert.deepEqual(res.error.context, { currentVersion: 5 });
});

test('an unknown user is user.not_found', async () => {
  const res = await setup(null).update(viewer, userId(1), { version: 1, displayName: 'X' });
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'user.not_found');
});

test('a change that changes nothing writes and records nothing', async () => {
  const { update, writes, recorder } = setup(employee(1));
  const res = await update(viewer, userId(1), { version: 1, displayName: 'Employee 1' });
  assert.ok(res.ok);
  assert.equal(writes.length, 0);
  assert.equal(recorder.changes.length, 0);
});

test('without user.manage: access.forbidden', async () => {
  const res = await setup(employee(1), { checker: denyAll }).update(viewer, userId(1), { version: 1, displayName: 'X' });
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'access.forbidden');
});

test('05-access §8: the last active administrator keeps the right and stays active', async () => {
  const target = employee(1, { isAdmin: true });
  for (const patch of [{ isAdmin: false }, { deactivated: true }]) {
    const { update, writes } = setup(target, {}, { admins: [] });
    const res = await update(viewer, userId(1), { version: 1, ...patch });
    assert.ok(!res.ok);
    assert.equal(res.error.code, 'user.last_admin');
    assert.equal(writes.length, 0);
  }
});

test('with another active administrator the right can be removed', async () => {
  const { update, writes } = setup(employee(1, { isAdmin: true }), {}, { admins: ['other'] });
  const res = await update(viewer, userId(1), { version: 1, isAdmin: false });
  assert.ok(res.ok);
  assert.equal(writes[0]?.write.isAdmin, false);
});

test('deactivation signs the person out everywhere and keeps the original moment while it lasts', async () => {
  const first = setup(employee(1));
  await first.update(viewer, userId(1), { version: 1, deactivated: true });
  assert.equal(first.writes[0]?.write.bumpSession, true);
  assert.deepEqual(first.writes[0]?.write.deactivatedAt, fixedClock().now());

  const before = new Date('2026-01-01T00:00:00.000Z');
  const again = setup(employee(1, { deactivatedAt: before }));
  await again.update(viewer, userId(1), { version: 1, displayName: 'Still off' });
  assert.deepEqual(again.writes[0]?.write.deactivatedAt, before);
  assert.equal(again.writes[0]?.write.bumpSession, false);

  const back = setup(employee(1, { deactivatedAt: before }));
  await back.update(viewer, userId(1), { version: 1, deactivated: false });
  assert.equal(back.writes[0]?.write.deactivatedAt, null);
});

test('user.manager_exists comes from the unique index and rolls the change back', async () => {
  const { update, recorder } = setup(manager(2, { deactivatedAt: new Date() }), {}, { outcome: { kind: 'manager_exists' } });
  const res = await update(viewer, userId(2), { version: 1, deactivated: false });
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'user.manager_exists');
  assert.equal(recorder.changes.length, 0);
});

test('Q-K6: a transfer between departments and a title swap are refused, with the rule', async () => {
  const transfer = await setup(employee(1)).update(viewer, userId(1), { version: 1, departmentId: DEPARTMENT_B });
  assert.ok(!transfer.ok);
  assert.equal(transfer.error.context?.['rule'], 'transfer_not_supported');
  const title = await setup(employee(1)).update(viewer, userId(1), { version: 1, jobTitleId: jobTitleId(2) });
  assert.ok(!title.ok);
  assert.equal(title.error.context?.['rule'], 'use_job_title_set');
});

test('an administrator without a department is given one: the department and the title must exist (INV-1)', async () => {
  const nobody = employee(1, { isAdmin: true, departmentId: null, jobTitleId: null });
  const given = { version: 1, departmentId: DEPARTMENT_A, role: 'employee' as const, jobTitleId: jobTitleId(2) };

  const ok = await setup(nobody).update(viewer, userId(1), given);
  assert.ok(ok.ok);

  const noDepartment = await setup(nobody, { departments: { find: async () => null } }).update(viewer, userId(1), given);
  assert.ok(!noDepartment.ok);
  assert.equal(noDepartment.error.code, 'department.not_found');

  const foreignTitle = await setup(nobody, { jobTitles: { find: async () => null } }).update(viewer, userId(1), given);
  assert.ok(!foreignTitle.ok);
  assert.equal(foreignTitle.error.code, 'job_title.not_found');
});
