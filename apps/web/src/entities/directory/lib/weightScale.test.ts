import { expect, test } from '@rstest/core';
import { validateScale } from './weightScale';

test('the default 10/15/20 scale is valid', () => {
  expect(validateScale({ s: 10, m: 15, l: 20 })).toBeUndefined();
});

test('the boundaries 1 and 100 are valid', () => {
  expect(validateScale({ s: 1, m: 2, l: 100 })).toBeUndefined();
});

test('values must be strictly increasing', () => {
  expect(validateScale({ s: 10, m: 10, l: 20 })).toBe('order');
  expect(validateScale({ s: 20, m: 15, l: 10 })).toBe('order');
});

test('values outside 1..100 are rejected', () => {
  expect(validateScale({ s: 0, m: 15, l: 20 })).toBe('range');
  expect(validateScale({ s: 10, m: 15, l: 101 })).toBe('range');
});

test('NaN and fractions are rejected', () => {
  expect(validateScale({ s: Number.NaN, m: 15, l: 20 })).toBe('not_integer');
  expect(validateScale({ s: 10.5, m: 15, l: 20 })).toBe('not_integer');
});
