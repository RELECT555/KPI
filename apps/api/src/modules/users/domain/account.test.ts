import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEPARTMENT_B } from '../../../platform/extensions/testing/index.js';
import { employee, jobTitleId, manager } from '../application/repository-fake.js';
import { accountDelta, applyPatch, checkShape, dropsAdministrator, validateDisplayName } from './account.js';

const rule = (res: { ok: boolean; error?: { context?: Record<string, unknown> } }) => (res.ok ? null : res.error?.context?.['rule']);

test('the three shapes of users_shape_check, and the rule each other one breaks', () => {
  assert.ok(checkShape({ role: 'employee', isAdmin: false, departmentId: DEPARTMENT_B, jobTitleId: jobTitleId(1) }).ok);
  assert.ok(checkShape({ role: 'manager', isAdmin: true, departmentId: DEPARTMENT_B, jobTitleId: null }).ok);
  assert.ok(checkShape({ role: 'employee', isAdmin: true, departmentId: null, jobTitleId: null }).ok);

  const shapes = [
    [{ role: 'employee', isAdmin: false, departmentId: DEPARTMENT_B, jobTitleId: null }, 'required_for_employee'],
    [{ role: 'manager', isAdmin: false, departmentId: DEPARTMENT_B, jobTitleId: jobTitleId(1) }, 'not_for_manager'],
    [{ role: 'employee', isAdmin: false, departmentId: null, jobTitleId: null }, 'required_unless_admin'],
    [{ role: 'manager', isAdmin: true, departmentId: null, jobTitleId: null }, 'manager_needs_department'],
    [{ role: 'employee', isAdmin: true, departmentId: null, jobTitleId: jobTitleId(1) }, 'no_job_title_without_department'],
  ] as const;
  for (const [shape, expected] of shapes) assert.equal(rule(checkShape(shape)), expected);
});

test('display name: trimmed, 1–200 characters', () => {
  const ok = validateDisplayName('  Ivan  ');
  assert.ok(ok.ok && ok.value === 'Ivan');
  assert.ok(!validateDisplayName('   ').ok);
  assert.ok(!validateDisplayName('x'.repeat(201)).ok);
});

test('a person with a department is never transferred; only a person without one is given a department', () => {
  const moved = applyPatch(employee(1), { departmentId: DEPARTMENT_B });
  assert.equal(rule(moved), 'transfer_not_supported');
  const out = applyPatch(employee(1), { departmentId: null });
  assert.equal(rule(out), 'transfer_not_supported');
});

test('the title of an existing employee changes through usersJobTitleSet, not here', () => {
  assert.equal(rule(applyPatch(employee(1), { jobTitleId: jobTitleId(2) })), 'use_job_title_set');
  assert.ok(applyPatch(employee(1), { jobTitleId: jobTitleId(1) }).ok);
});

test('employee -> manager clears the title; manager -> employee needs one', () => {
  const toManager = applyPatch(employee(1), { role: 'manager' });
  assert.ok(toManager.ok && toManager.value.jobTitleId === null);
  assert.equal(rule(applyPatch(manager(2), { role: 'employee' })), 'required_for_employee');
  const back = applyPatch(manager(2), { role: 'employee', jobTitleId: jobTitleId(3) });
  assert.ok(back.ok && back.value.jobTitleId === jobTitleId(3));
});

test('delta lists only what really changed, as before/after pairs', () => {
  const before = employee(1);
  const after = applyPatch(before, { displayName: 'New', deactivated: true });
  assert.ok(after.ok);
  assert.deepEqual(accountDelta(before, after.value), { displayName: ['Employee 1', 'New'], deactivated: [false, true] });
});

test('dropsAdministrator: removing the right or deactivating an ACTIVE administrator', () => {
  const adminUser = employee(1, { isAdmin: true });
  const change = (patch: Parameters<typeof applyPatch>[1]) => {
    const res = applyPatch(adminUser, patch);
    assert.ok(res.ok);
    return res.value;
  };
  assert.equal(dropsAdministrator(adminUser, change({ isAdmin: false })), true);
  assert.equal(dropsAdministrator(adminUser, change({ deactivated: true })), true);
  assert.equal(dropsAdministrator(adminUser, change({ displayName: 'Same right' })), false);
  assert.equal(dropsAdministrator(employee(2), change({})), false);
});
