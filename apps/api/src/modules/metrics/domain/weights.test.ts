import assert from 'node:assert/strict';
import { test } from 'node:test';
import { summarizeWeights } from './weights.js';

const fixed = (weight: number) => ({ kind: 'fixed', weight }) as const;

test('weights adding up to 100 are distributed', () => {
  assert.deepEqual(summarizeWeights([fixed(40), fixed(35), fixed(25)]), {
    fixedCount: 3,
    manualCount: 0,
    fixedWeightTotal: 100,
    remaining: 0,
    excess: 0,
    status: 'distributed',
  });
});

test('three thirds are 100 within the tolerance of 0.001, without float noise', () => {
  const res = summarizeWeights([fixed(33.333), fixed(33.333), fixed(33.334)]);
  assert.equal(res.status, 'distributed');
  assert.equal(summarizeWeights([fixed(33.333), fixed(33.333), fixed(33.333)]).status, 'distributed'); // 99.999
  assert.equal(summarizeWeights([fixed(33.33), fixed(33.33), fixed(33.33)]).status, 'remaining'); // 99.99
});

test('less than 100 leaves a remainder, more than 100 an excess', () => {
  const under = summarizeWeights([fixed(40), fixed(35)]);
  assert.deepEqual([under.status, under.remaining, under.excess, under.fixedWeightTotal], ['remaining', 25, 0, 75]);
  const over = summarizeWeights([fixed(60), fixed(55)]);
  assert.deepEqual([over.status, over.remaining, over.excess, over.fixedWeightTotal], ['exceeded', 0, 15, 115]);
});

test('no criteria at all: the whole 100 is still to distribute', () => {
  const none = summarizeWeights([]);
  assert.deepEqual([none.status, none.remaining, none.fixedWeightTotal], ['remaining', 100, 0]);
});

test('with a manual criterion the weights are normalised and no 100% is required', () => {
  const mixed = summarizeWeights([fixed(40), { kind: 'manual' }]);
  assert.equal(mixed.status, 'not_required');
  assert.equal(mixed.manualCount, 1);
  assert.equal(mixed.fixedCount, 1);
});
