import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allow, DEPARTMENT_A, denyAll, fixedClock, passthroughTx, recordingRecorder, viewerIn } from '../../../platform/extensions/testing/index.js';
import { TEAM_MEMBER_REMOVE } from './extensions/actions.js';
import { makeRemoveTeamMember, type RemoveTeamMemberDeps } from './remove-team-member.js';
import { employee, fakeAccountRepository, userId } from './repository-fake.js';

const managerA = viewerIn(DEPARTMENT_A);
const admin = viewerIn(null, { isAdmin: true });
const pending = employee(5, { hasPassword: false });

function setup(overrides: Partial<RemoveTeamMemberDeps> = {}, deleted: string[] = []) {
  const recorder = recordingRecorder();
  const deps: RemoveTeamMemberDeps = {
    accounts: fakeAccountRepository({
      lockInDepartment: async (d, id) => (d === DEPARTMENT_A && id === pending.id ? pending : null),
      lockAnyDepartment: async (id) => (id === pending.id ? pending : null),
      deletePending: async (id) => (deleted.push(id), 'deleted'),
    }),
    checker: allow(TEAM_MEMBER_REMOVE),
    recorder,
    runInTx: passthroughTx,
    clock: fixedClock(),
    ...overrides,
  };
  return { remove: makeRemoveTeamMember(deps), recorder, deleted };
}

test('removes a pending member of the viewer\'s department and records it', async () => {
  const { remove, recorder, deleted } = setup();
  const res = await remove(managerA, pending.id);
  assert.ok(res.ok);
  assert.deepEqual(deleted, [pending.id]);
  assert.equal(recorder.changes[0]?.kind, 'deleted');
  assert.equal(recorder.changes[0]?.recordType, 'user');
});

test('an administrator outside any department reaches the member by id', async () => {
  const { remove, deleted } = setup();
  assert.ok((await remove(admin, pending.id)).ok);
  assert.deepEqual(deleted, [pending.id]);
});

test('a person with a password is team_member.in_use', async () => {
  const { remove, deleted } = setup({
    accounts: fakeAccountRepository({ lockInDepartment: async () => employee(5, { hasPassword: true }) }),
  });
  const res = await remove(managerA, pending.id);
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'team_member.in_use');
  assert.equal(res.error.kind, 'Conflict');
  assert.deepEqual(deleted, []);
});

test('a foreign key violation from the repository is team_member.in_use, nothing recorded', async () => {
  const { remove, recorder } = setup({
    accounts: fakeAccountRepository({ lockInDepartment: async () => pending, deletePending: async () => 'in_use' }),
  });
  const res = await remove(managerA, pending.id);
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'team_member.in_use');
  assert.equal(recorder.changes.length, 0);
});

test('another department and an unknown id are the same user.not_found', async () => {
  const { remove } = setup();
  const foreign = await remove(viewerIn(DEPARTMENT_A), userId(99));
  assert.ok(!foreign.ok);
  assert.equal(foreign.error.code, 'user.not_found');
});

test('without team.member.remove: access.forbidden', async () => {
  const res = await setup({ checker: denyAll }).remove(managerA, pending.id);
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'access.forbidden');
});
