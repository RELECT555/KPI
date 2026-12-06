import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ADMIN_ACTIONS, EMPLOYEE_ACTIONS, MANAGER_ACTIONS } from './role-actions.js';

// The document owns the matrix (docs/backend/05-access.md §4); this constant is
// its copy, and the test fails on the first cell that differs.
const DOC = new URL('../../../../../../docs/backend/05-access.md', import.meta.url);
const ROW = /^\| `([a-z_.]+)` \| (✅|—) \| (✅|—) \| (✅|—) \|/;

function matrix() {
  const columns = { employee: new Set<string>(), manager: new Set<string>(), admin: new Set<string>() };
  for (const line of readFileSync(DOC, 'utf8').split(/\r?\n/)) {
    const m = ROW.exec(line);
    if (!m) continue;
    if (m[2] === '✅') columns.employee.add(m[1]!);
    if (m[3] === '✅') columns.manager.add(m[1]!);
    if (m[4] === '✅') columns.admin.add(m[1]!);
  }
  return columns;
}

const sorted = (xs: Iterable<string>) => [...xs].sort();

test('the document matrix parses', () => {
  const m = matrix();
  assert.ok(m.employee.size > 0 && m.manager.size > 0 && m.admin.size > 0);
});

test('role-actions.ts equals the matrix of 05-access.md, column by column', () => {
  const m = matrix();
  assert.deepEqual(sorted(EMPLOYEE_ACTIONS), sorted(m.employee));
  assert.deepEqual(sorted(MANAGER_ACTIONS), sorted(m.manager));
  assert.deepEqual(sorted(ADMIN_ACTIONS), sorted(m.admin));
});

test('invite.manage: a manager and an administrator, never an employee', () => {
  assert.ok(MANAGER_ACTIONS.includes('invite.manage'));
  assert.ok(ADMIN_ACTIONS.includes('invite.manage'));
  assert.ok(!EMPLOYEE_ACTIONS.includes('invite.manage'));
});
