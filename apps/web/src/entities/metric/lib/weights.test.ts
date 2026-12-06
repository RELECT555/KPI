import { expect, test } from '@rstest/core';
import type { Criterion } from '../model/types';
import { fixedTotalOf, formatWeight } from './weights';

const criterion = (over: Partial<Criterion>): Criterion => ({
  id: 'c',
  metricId: 'm',
  kind: 'fixed',
  title: 'T',
  description: '',
  position: 0,
  weight: null,
  source: null,
  weights: null,
  projectId: null,
  version: 1,
  ...over,
});

test('only fixed weights are summed', () => {
  const metric = {
    criteria: [
      criterion({ weight: 30 }),
      criterion({ weight: 12.5 }),
      criterion({ kind: 'manual', source: 'free', weights: { s: 10, m: 15, l: 20 } }),
    ],
  };
  expect(fixedTotalOf(metric)).toBe(42.5);
});

test('a metric without criteria totals zero', () => {
  expect(fixedTotalOf({ criteria: [] })).toBe(0);
});

test('weights are shown without trailing zeros', () => {
  expect(formatWeight(30, 'en')).toBe('30');
  expect(formatWeight(12.5, 'en')).toBe('12.5');
});
