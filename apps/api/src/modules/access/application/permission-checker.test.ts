import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEPARTMENT_A, viewerIn } from '../../../platform/extensions/testing/index.js';
import type { ViewerAccount } from '../../users/ports/index.js';
import { buildActionRegistry } from './action-registry.js';
import { makeGetMyAccess } from './get-my-access.js';
import { makePermissionChecker } from './permission-checker.js';

const name = { ru: 'х', en: 'x' };
const registry = buildActionRegistry([
  { key: 'directory.read', name },
  { key: 'directory.manage', name },
  { key: 'user.manage', name },
  { key: 'review.score', name },
]);

const account = (overrides: Partial<ViewerAccount> = {}): ViewerAccount => ({
  id: viewerIn(DEPARTMENT_A).id,
  role: 'manager',
  isAdmin: false,
  departmentId: DEPARTMENT_A,
  deactivated: false,
  ...overrides,
});

const checkerFor = (row: ViewerAccount | null) => makePermissionChecker({ accounts: { find: async () => row }, registry });

test('can: yes for an action of the role, no for one of another role', async () => {
  const checker = checkerFor(account());
  assert.equal(await checker.can(viewerIn(DEPARTMENT_A), 'review.score'), true);
  assert.equal(await checker.can(viewerIn(DEPARTMENT_A), 'user.manage'), false);
});

test('can: an undeclared action, an unknown user and a deactivated one are refusals, not errors', async () => {
  assert.equal(await checkerFor(account()).can(viewerIn(DEPARTMENT_A), 'metric.manage'), false);
  assert.equal(await checkerFor(null).can(viewerIn(DEPARTMENT_A), 'directory.read'), false);
  assert.equal(await checkerFor(account({ deactivated: true })).can(viewerIn(DEPARTMENT_A), 'directory.read'), false);
});

test('can decides by the stored row, not by the isAdmin the caller claims', async () => {
  const checker = checkerFor(account({ isAdmin: false }));
  assert.equal(await checker.can(viewerIn(DEPARTMENT_A, { isAdmin: true }), 'user.manage'), false);
});

test('accessMe: the actions of the row, sorted; a deactivated user gets none', async () => {
  const mine = await makeGetMyAccess({ accounts: { find: async () => account({ isAdmin: true }) }, registry })(viewerIn(DEPARTMENT_A).id);
  assert.ok(mine.ok);
  assert.deepEqual(mine.value.actions, ['directory.manage', 'directory.read', 'review.score', 'user.manage']);
  const none = await makeGetMyAccess({ accounts: { find: async () => account({ deactivated: true }) }, registry })(viewerIn(DEPARTMENT_A).id);
  assert.ok(none.ok);
  assert.deepEqual(none.value.actions, []);
});

test('the registry refuses a doubled or malformed key at boot', () => {
  assert.throws(() => buildActionRegistry([{ key: 'a.b', name }, { key: 'a.b', name }]), /declared twice/);
  assert.throws(() => buildActionRegistry([{ key: 'nonsense', name }]), /not entity\.verb/);
});
