import { expect, test } from '@rstest/core';
import { parsePercent, weightLabel } from './weight';

test('a percent is 1–100 with at most two decimals; a comma is a decimal sign', () => {
  expect(parsePercent('15')).toEqual({ value: 15 });
  expect(parsePercent(' 12,5 ')).toEqual({ value: 12.5 });
  expect(parsePercent('100')).toEqual({ value: 100 });
  expect(parsePercent('0.99')).toEqual({ error: 'range' });
  expect(parsePercent('101')).toEqual({ error: 'range' });
  expect(parsePercent('12.345')).toEqual({ error: 'decimals' });
  expect(parsePercent('')).toEqual({ error: 'not_a_number' });
  expect(parsePercent('abc')).toEqual({ error: 'not_a_number' });
  expect(parsePercent('-5')).toEqual({ error: 'not_a_number' });
});

test('a weight reads as name and percent', () => {
  expect(weightLabel({ name: 'M', percent: 15 })).toBe('M · 15%');
});
