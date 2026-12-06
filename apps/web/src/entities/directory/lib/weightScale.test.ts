import { expect, test } from '@rstest/core';
import { invalidSizes, validateScale } from './weightScale';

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

test('a valid scale marks no size', () => {
  expect(invalidSizes({ s: 10, m: 15, l: 20 })).toEqual([]);
  expect(invalidSizes({ s: 1, m: 2, l: 100 })).toEqual([]);
});

test('only the sizes that are not whole numbers are marked', () => {
  expect(invalidSizes({ s: 10, m: Number.NaN, l: 20 })).toEqual(['m']);
  expect(invalidSizes({ s: 10.5, m: 15, l: Number.NaN })).toEqual(['s', 'l']);
});

test('only the sizes outside 1..100 are marked', () => {
  expect(invalidSizes({ s: 0, m: 15, l: 20 })).toEqual(['s']);
  expect(invalidSizes({ s: 10, m: 15, l: 101 })).toEqual(['l']);
});

test('a broken order marks the pair, not the size that is fine', () => {
  expect(invalidSizes({ s: 10, m: 5, l: 20 })).toEqual(['s', 'm']);
  expect(invalidSizes({ s: 10, m: 15, l: 15 })).toEqual(['m', 'l']);
  expect(invalidSizes({ s: 20, m: 15, l: 10 })).toEqual(['s', 'm', 'l']);
});

test('invalidSizes is empty exactly when validateScale accepts', () => {
  for (const s of [0, 1, 10, 50, 101, Number.NaN]) {
    for (const m of [0, 2, 10, 50, 100]) {
      for (const l of [1, 10, 11, 100, 101]) {
        const values = { s, m, l };
        expect(invalidSizes(values).length === 0).toBe(validateScale(values) === undefined);
      }
    }
  }
});
