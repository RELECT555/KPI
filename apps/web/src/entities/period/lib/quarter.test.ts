import { expect, test } from '@rstest/core';
import { nextQuarter } from './quarter';
import type { Period } from '../model/types';

const period = (year: number, quarter: 1 | 2 | 3 | 4): Period => ({
  id: `${year}-${quarter}`,
  departmentId: 'd1',
  year,
  quarter,
  title: `Q${quarter} ${year}`,
  startsOn: '',
  endsOn: '',
  deadlineOn: '',
  status: 'published',
  publishedAt: null,
  version: 1,
});

test('the quarter after the newest period', () => {
  expect(nextQuarter([period(2026, 2), period(2026, 3)], new Date(2026, 0, 1))).toEqual({ year: 2026, quarter: 4 });
});

test('a year rolls over after Q4', () => {
  expect(nextQuarter([period(2026, 4)], new Date(2026, 0, 1))).toEqual({ year: 2027, quarter: 1 });
});

test('no periods yet: the quarter of today', () => {
  expect(nextQuarter([], new Date(2026, 11, 6))).toEqual({ year: 2026, quarter: 4 });
});
