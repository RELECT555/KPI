import { expect, test } from '@rstest/core';
import type { TeamMember } from '@/entities/team-member';
import { nextStep } from './next-step';

const member = (employeeId: string, status: TeamMember['status']) => ({ employeeId, status }) as TeamMember;
const notReviewed = { ready: false, reason: 'review_not_reviewed', action: 'review' } as const;

test('a submitted self-assessment is the next step', () => {
  const members = [member('a', 'draft'), member('b', 'submitted'), member('c', 'submitted')];
  expect(nextStep(members, notReviewed)).toEqual({ kind: 'review', member: members[1], waiting: 2 });
});

test('broken settings come before reviews', () => {
  expect(nextStep([member('a', 'submitted')], { ready: false, reason: 'no_metrics', action: 'metrics' })).toEqual({ kind: 'readiness' });
});

test('nothing to review: waiting for the team', () => {
  expect(nextStep([member('a', 'draft')], notReviewed)).toEqual({ kind: 'wait', waiting: 1, received: false });
  expect(nextStep([member('a', 'draft'), member('b', 'reviewed')], notReviewed)).toEqual({ kind: 'wait', waiting: 1, received: true });
});

test('all reviewed or an empty team: the readiness panel', () => {
  expect(nextStep([member('a', 'reviewed')], { ready: true })).toEqual({ kind: 'readiness' });
  expect(nextStep([], undefined)).toEqual({ kind: 'readiness' });
});
