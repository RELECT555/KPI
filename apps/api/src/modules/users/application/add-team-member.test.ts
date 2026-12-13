import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  allow,
  counterIds,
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
import { USER_MANAGE } from '../../departments/ports/index.js';
import { azurePerson, fakeAzurePeopleRepository } from './azure-people-fakes.js';
import { makeAddTeamMember, type AddTeamMemberDeps } from './add-team-member.js';
import { TEAM_MEMBER_ADD } from './extensions/actions.js';
import type { NewPendingAccount } from './ports.js';
import { employee, fakeAccountRepository, jobTitleId } from './repository-fake.js';

const managerA = viewerIn(DEPARTMENT_A);
const admin = viewerIn(null, { isAdmin: true });
const input = { azurePersonId: azurePerson().id, role: 'employee' as const, jobTitleId: jobTitleId(1) };

function setup(overrides: Partial<AddTeamMemberDeps> = {}) {
  const inserted: NewPendingAccount[] = [];
  const recorder = recordingRecorder();
  const deps: AddTeamMemberDeps = {
    accounts: fakeAccountRepository({
      insertPending: async (a) => (
        inserted.push(a),
        { kind: 'created', user: employee(7, { id: a.id, email: a.email, displayName: a.displayName, hasPassword: false, departmentId: a.departmentId }) }
      ),
      lockAnyDepartment: async (id) => employee(7, { id, hasPassword: false }),
    }),
    people: fakeAzurePeopleRepository({ findAddable: async () => azurePerson() }),
    departments: { find: async (id) => ({ id, name: 'Demo' }) },
    jobTitles: { find: async (d, id) => (d === DEPARTMENT_A ? { id, departmentId: d, name: 'Разработчик' } : null) },
    checker: allow(TEAM_MEMBER_ADD),
    recorder,
    idempotency: memoryIdempotency(),
    runInTx: passthroughTx,
    clock: fixedClock(),
    ids: counterIds(),
    ...overrides,
  };
  return { add: makeAddTeamMember(deps), inserted, recorder };
}

test('a manager adds an employee to their own department: pending, lower-case e-mail, the Azure name, no secrets in history', async () => {
  const { add, inserted, recorder } = setup();
  const res = await add(managerA, input, idem());
  assert.ok(res.ok);
  assert.deepEqual(inserted, [
    {
      id: '10000000-0000-4000-8000-000000000001',
      email: 'ann.lee@example.test',
      displayName: 'Ann Lee',
      role: 'employee',
      departmentId: DEPARTMENT_A,
      jobTitleId: jobTitleId(1),
      azurePersonId: azurePerson().id,
      now: fixedClock().now(),
    },
  ]);
  assert.equal(res.value.hasPassword, false);
  const change = recorder.changes[0];
  assert.equal(change?.kind, 'created');
  assert.equal(change?.recordType, 'user');
  assert.equal(change?.departmentId, DEPARTMENT_A);
  assert.ok(!/password|hash/i.test(JSON.stringify(change)));
});

test('a manager cannot choose another department: the one in the request is ignored', async () => {
  const { add, inserted } = setup();
  const res = await add(managerA, { ...input, departmentId: DEPARTMENT_B }, idem());
  assert.ok(res.ok);
  assert.equal(inserted[0]?.departmentId, DEPARTMENT_A);
});

test('an administrator names the department; without one it is validation.invalid', async () => {
  const { add, inserted } = setup();
  const ok = await add(admin, { ...input, departmentId: DEPARTMENT_A }, idem());
  assert.ok(ok.ok);
  assert.equal(inserted[0]?.departmentId, DEPARTMENT_A);

  const bad = await setup().add(admin, input, idem());
  assert.ok(!bad.ok);
  assert.equal(bad.error.code, 'validation.invalid');
  assert.equal(bad.error.context?.['field'], 'departmentId');
});

test('an unknown department named by an administrator is department.not_found', async () => {
  const res = await setup({ departments: { find: async () => null } }).add(admin, { ...input, departmentId: DEPARTMENT_A }, idem());
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'department.not_found');
});

test('role manager needs user.manage as well: a manager without it gets access.forbidden, with it adds a manager', async () => {
  const { add, inserted } = setup();
  const denied = await add(managerA, { azurePersonId: input.azurePersonId, role: 'manager' }, idem());
  assert.ok(!denied.ok);
  assert.equal(denied.error.code, 'access.forbidden');
  assert.equal(inserted.length, 0);

  const allowed = setup({ checker: allow(TEAM_MEMBER_ADD, USER_MANAGE) });
  const res = await allowed.add(admin, { azurePersonId: input.azurePersonId, role: 'manager', departmentId: DEPARTMENT_A }, idem());
  assert.ok(res.ok);
  assert.equal(allowed.inserted[0]?.role, 'manager');
  assert.equal(allowed.inserted[0]?.jobTitleId, null);
});

test('a second active manager is user.manager_exists', async () => {
  const { add, recorder } = setup({
    checker: allow(TEAM_MEMBER_ADD, USER_MANAGE),
    accounts: fakeAccountRepository({ insertPending: async () => ({ kind: 'manager_exists' }) }),
  });
  const res = await add(managerA, { azurePersonId: input.azurePersonId, role: 'manager' }, idem());
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'user.manager_exists');
  assert.equal(recorder.changes.length, 0);
});

test('a job title of another department is job_title.not_found; an employee without a title is validation.invalid', async () => {
  const { add } = setup({ jobTitles: { find: async () => null } });
  const res = await add(managerA, input, idem());
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'job_title.not_found');

  const missing = await setup().add(managerA, { azurePersonId: input.azurePersonId, role: 'employee' }, idem());
  assert.ok(!missing.ok);
  assert.equal(missing.error.code, 'validation.invalid');
  assert.equal(missing.error.context?.['field'], 'jobTitleId');
});

test('a hidden or taken person (findAddable = null) and a unique collision are the same azure_person.not_found', async () => {
  const hidden = await setup({ people: fakeAzurePeopleRepository({ findAddable: async () => null }) }).add(managerA, input, idem());
  const collided = await setup({ accounts: fakeAccountRepository({ insertPending: async () => ({ kind: 'email_taken' }) }) }).add(managerA, input, idem());
  for (const res of [hidden, collided]) {
    assert.ok(!res.ok);
    assert.equal(res.error.code, 'azure_person.not_found');
    assert.equal(res.error.kind, 'NotFound');
  }
  assert.deepEqual(hidden.ok ? null : hidden.error.context, collided.ok ? null : collided.error.context);
  assert.equal(hidden.ok ? '' : hidden.error.message, collided.ok ? '' : collided.error.message);
});

test('without team.member.add: access.forbidden, nothing is read', async () => {
  const { add } = setup({ checker: denyAll, people: fakeAzurePeopleRepository() });
  const res = await add(managerA, input, idem());
  assert.ok(!res.ok);
  assert.equal(res.error.code, 'access.forbidden');
});

test('INV-6: the same key replays the member without a second insert; another body is idempotency.mismatch', async () => {
  const { add, inserted, recorder } = setup();
  const first = await add(managerA, input, idem());
  const second = await add(managerA, input, idem());
  assert.ok(first.ok && second.ok);
  assert.equal(second.value.id, first.value.id);
  assert.equal(inserted.length, 1);
  assert.equal(recorder.changes.length, 1);
  const mismatch = await add(managerA, input, idem('key-0000-0001', 'hash-other'));
  assert.ok(!mismatch.ok);
  assert.equal(mismatch.error.code, 'idempotency.mismatch');
});

test('adding an employee automatically updates the active quarter in the same transaction', async () => {
  const added: string[] = [];
  const { add } = setup({ onEmployeeAddedInTx: async (_tx, employee) => { added.push(employee.id); } });
  const result = await add(managerA, input, idem());
  assert.ok(result.ok);
  assert.deepEqual(added, [result.value.id]);
});
