import { expect, test } from '@rstest/core';
import type { RosterMember } from '@/shared/api/generated/users';
import { planDrop } from './drop';

const person = { id: 'a1', name: 'Анна', email: 'anna@example.test', avatar: null };
const user = (over: Partial<RosterMember> = {}): RosterMember => ({
  id: 'u1',
  email: 'ivan@example.test',
  displayName: 'Иван',
  role: 'employee',
  isAdmin: false,
  departmentId: 'd1',
  jobTitleId: 'dev',
  status: 'pending',
  version: 3,
  avatar: null,
  ...over,
});

test('a person of the list dropped on a column joins the team there; on the list again it is nothing', () => {
  expect(planDrop({ kind: 'person', person }, { kind: 'column', jobTitleId: 'dev' })).toEqual({ type: 'add', person, jobTitleId: 'dev' });
  expect(planDrop({ kind: 'person', person }, { kind: 'column', jobTitleId: null })).toEqual({ type: 'add', person, jobTitleId: null });
  expect(planDrop({ kind: 'person', person }, { kind: 'panel' })).toBeNull();
});

test('a member moves to another job title; the same one, or «без должности», is not a move', () => {
  const ivan = user();
  expect(planDrop({ kind: 'member', user: ivan }, { kind: 'column', jobTitleId: 'an' })).toEqual({ type: 'move', user: ivan, jobTitleId: 'an' });
  expect(planDrop({ kind: 'member', user: ivan }, { kind: 'column', jobTitleId: 'dev' })).toBeNull();
  expect(planDrop({ kind: 'member', user: ivan }, { kind: 'column', jobTitleId: null })).toBeNull();
});

test('a member without a job title can be given one', () => {
  const ivan = user({ jobTitleId: null });
  expect(planDrop({ kind: 'member', user: ivan }, { kind: 'column', jobTitleId: 'dev' })).toEqual({ type: 'move', user: ivan, jobTitleId: 'dev' });
});

test('only a pending member goes back to the list: one who has signed in cannot be removed', () => {
  const pending = user();
  expect(planDrop({ kind: 'member', user: pending }, { kind: 'panel' })).toEqual({ type: 'remove', user: pending });
  expect(planDrop({ kind: 'member', user: user({ status: 'active' }) }, { kind: 'panel' })).toBeNull();
});

test('a drop outside every target is nothing', () => {
  expect(planDrop({ kind: 'person', person }, undefined)).toBeNull();
  expect(planDrop(undefined, { kind: 'panel' })).toBeNull();
});
