import { expect, test } from '@rstest/core';
import type { TeamMember } from '@/entities/team-member';
import { byAttention, stageStep } from './roster';

const m = (employeeId: string, status: TeamMember['status']) => ({ employeeId, status }) as TeamMember;

test('submitted first, finished last, the server order kept inside a group', () => {
  const sorted = byAttention([m('a', 'reviewed'), m('b', 'draft'), m('c', 'submitted'), m('d', 'draft'), m('e', 'submitted')]);
  expect(sorted.map((x) => x.employeeId)).toEqual(['c', 'e', 'b', 'd', 'a']);
});

test('does not reorder the list it was given', () => {
  const given = [m('a', 'reviewed'), m('b', 'submitted')];
  byAttention(given);
  expect(given.map((x) => x.employeeId)).toEqual(['a', 'b']);
});

test('the stage is a position on the way', () => {
  expect([stageStep('draft'), stageStep('submitted'), stageStep('reviewed')]).toEqual([1, 2, 3]);
});
