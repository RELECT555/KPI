import { expect, test } from '@rstest/core';
import { countByStatus, filterMembers, jobTitlesOf, parseStatus } from './filters';
import type { TeamMember } from '../model/types';

const member = (over: Partial<TeamMember>): TeamMember => ({
  reviewId: 'r',
  employeeId: 'e',
  displayName: 'Алексей Громов',
  jobTitle: { id: 'dev', name: 'Разработчик' },
  status: 'draft',
  returned: false,
  scored: 0,
  total: 4,
  percent: null,
  ...over,
});

const team = [
  member({ employeeId: '1', displayName: 'Алексей Громов', status: 'submitted' }),
  member({ employeeId: '2', displayName: 'Мария Ковалёва', status: 'reviewed', jobTitle: { id: 'an', name: 'Аналитик' } }),
  member({ employeeId: '3', displayName: 'Дмитрий Орлов', status: 'draft', jobTitle: { id: 'ds', name: 'Дизайнер' } }),
];

test('status filter keeps only that status', () => {
  const rows = filterMembers(team, { status: 'reviewed', q: '', jobTitle: '' });
  expect(rows.map((m) => m.employeeId)).toEqual(['2']);
});

test('search ignores case and surrounding spaces', () => {
  expect(filterMembers(team, { status: 'all', q: '  КОВАЛ ', jobTitle: '' }).map((m) => m.employeeId)).toEqual(['2']);
});

test('job title filter and search combine', () => {
  expect(filterMembers(team, { status: 'all', q: 'а', jobTitle: 'dev' }).map((m) => m.employeeId)).toEqual(['1']);
});

test('an unknown status in the URL means all', () => {
  expect(parseStatus('bogus')).toBe('all');
  expect(parseStatus(null)).toBe('all');
  expect(parseStatus('submitted')).toBe('submitted');
});

test('counters and job titles of the team', () => {
  expect(countByStatus(team)).toEqual({ all: 3, draft: 1, submitted: 1, reviewed: 1 });
  expect(jobTitlesOf(team).map((j) => j.name)).toEqual(['Разработчик', 'Аналитик', 'Дизайнер']);
});
