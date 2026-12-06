import assert from 'node:assert/strict';
import { test } from 'node:test';
import { effectiveActions } from './access.js';

const all = { has: () => true };

test('an employee gets the employee actions and nothing of the manager', () => {
  const actions = effectiveActions({ role: 'employee', isAdmin: false, hasDepartment: true }, all);
  assert.ok(actions.includes('review.self.write'));
  assert.ok(actions.includes('results.read.own'));
  assert.ok(!actions.includes('metric.manage'));
  assert.ok(!actions.includes('user.manage'));
});

test('a manager scores and publishes but cannot manage accounts', () => {
  const actions = effectiveActions({ role: 'manager', isAdmin: false, hasDepartment: true }, all);
  assert.ok(actions.includes('review.score'));
  assert.ok(actions.includes('period.publish'));
  assert.ok(!actions.includes('user.manage'));
  assert.ok(!actions.includes('review.self.write'));
});

test('is_admin adds to the role and never takes from it', () => {
  const manager = effectiveActions({ role: 'manager', isAdmin: false, hasDepartment: true }, all);
  const both = effectiveActions({ role: 'manager', isAdmin: true, hasDepartment: true }, all);
  assert.ok(both.includes('user.manage'));
  for (const action of manager) assert.ok(both.includes(action), action);
});

test('an administrator outside any department has only the administrator actions', () => {
  const actions = effectiveActions({ role: 'employee', isAdmin: true, hasDepartment: false }, all);
  assert.deepEqual(actions, [
    'directory.manage',
    'directory.read',
    'invite.manage',
    'team.member.add',
    'team.member.remove',
    'user.manage',
  ]);
});

test('an action no module declared is a refusal, and the answer is sorted and unique', () => {
  const declared = new Set(['directory.read', 'directory.manage']);
  const actions = effectiveActions({ role: 'manager', isAdmin: true, hasDepartment: true }, declared);
  assert.deepEqual(actions, ['directory.manage', 'directory.read']);
});
