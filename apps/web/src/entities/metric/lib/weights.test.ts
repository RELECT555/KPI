import { expect, test } from '@rstest/core';
import type { Criterion } from '../model/types';
import { fixedTotalOf, formatWeight, parseWeight, weightErrorOf } from './weights';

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

test('a typed weight is read with a comma or a dot', () => {
  expect(parseWeight('12,5')).toBe(12.5);
  expect(parseWeight(' 7.25 ')).toBe(7.25);
});

test.each([
  ['', 'weight_required'],
  ['  ', 'weight_required'],
  ['abc', 'weight_required'],
  ['0', 'weight_range'],
  ['101', 'weight_range'],
  ['1,2345', 'weight_precision'],
  ['12,5', undefined],
  ['1', undefined],
  ['100', undefined],
  ['0,001', 'weight_range'],
])('weightErrorOf(%j) is %s', (raw, expected) => {
  expect(weightErrorOf(raw)).toBe(expected);
});
