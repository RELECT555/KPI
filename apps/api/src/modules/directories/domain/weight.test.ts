import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_WEIGHTS, validateWeightName, validateWeightPercent } from './weight.js';

test('a name is trimmed and must be 1–50 characters', () => {
  assert.deepEqual(validateWeightName('  Критичный '), { ok: true, value: 'Критичный' });
  assert.equal(validateWeightName('   ').ok, false);
  assert.equal(validateWeightName('я'.repeat(50)).ok, true);
  assert.equal(validateWeightName('я'.repeat(51)).ok, false);
});

test('a percent is 1–100 with at most two decimals; there is no S < M < L rule', () => {
  for (const good of [1, 15, 15.5, 15.25, 100]) assert.equal(validateWeightPercent(good).ok, true, String(good));
  for (const bad of [0, 0.99, 100.01, 101, -5, 15.001, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.equal(validateWeightPercent(bad).ok, false, String(bad));
  }
});

test('a new department starts with S 10, M 15, L 20', () => {
  assert.deepEqual(DEFAULT_WEIGHTS, [
    { name: 'S', percent: 10 },
    { name: 'M', percent: 15 },
    { name: 'L', percent: 20 },
  ]);
});
