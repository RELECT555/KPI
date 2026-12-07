import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { breakdownReview, DEFAULT_METRIC_WEIGHTS, isAssessmentScore, isMetricWeights, scoreReview } from './index.js';

describe('scoreReview', () => {
  it('one item of weight 10 and score 100 → 10 (the weight is the share of the bonus)', () => {
    assert.equal(scoreReview([{ weight: 10, score: 100 }]), 10);
  });

  it('weights 15 and 20, scores 80 and 100 → 32', () => {
    assert.equal(scoreReview([{ weight: 15, score: 80 }, { weight: 20, score: 100 }]), 32);
  });

  it('weights summing to 100 with all scores 100 → 100', () => {
    assert.equal(scoreReview([{ weight: 60, score: 100 }, { weight: 40, score: 100 }]), 100);
  });

  it('zero is a filled score', () => {
    assert.equal(scoreReview([{ weight: 10, score: 0 }, { weight: 10, score: 100 }]), 10);
    assert.equal(scoreReview([{ weight: 10, score: 0 }]), 0);
  });

  it('skips unscored items and returns undefined when none are scored', () => {
    assert.equal(scoreReview([{ weight: 10, score: undefined }, { weight: 10, score: 60 }]), 6);
    assert.equal(scoreReview([{ weight: 10, score: undefined }]), undefined);
    assert.equal(scoreReview([]), undefined);
  });

  it('rounds to tenths only at the end', () => {
    assert.equal(scoreReview([{ weight: 7, score: 33 }, { weight: 7, score: 33 }]), 4.6); // 4.62
  });
});

describe('validators', () => {
  it('isAssessmentScore accepts 0..100 only', () => {
    assert.equal(isAssessmentScore(0), true);
    assert.equal(isAssessmentScore(100), true);
    assert.equal(isAssessmentScore(101), false);
    assert.equal(isAssessmentScore(-1), false);
    assert.equal(isAssessmentScore(Number.NaN), false);
    assert.equal(isAssessmentScore('5'), false);
  });

  it('isMetricWeights needs 1 ≤ S < M < L ≤ 100', () => {
    assert.equal(isMetricWeights(DEFAULT_METRIC_WEIGHTS), true);
    assert.equal(isMetricWeights({ s: 15, m: 15, l: 20 }), false);
    assert.equal(isMetricWeights({ s: 0, m: 15, l: 20 }), false);
    assert.equal(isMetricWeights({ s: 10, m: 15, l: 101 }), false);
  });
});

describe('breakdownReview', () => {
  it('splits the total into scores, weights and contributions per group', () => {
    const result = breakdownReview([
      { id: 'quality', items: [{ weight: 15, score: 80 }, { weight: 20, score: 100 }] },
      { id: 'growth', items: [{ weight: 15, score: 0 }] },
    ]);
    assert.ok(result);
    assert.equal(result.total, 32); // (15·80 + 20·100 + 15·0) / 100
    assert.deepEqual(result.groups, [
      { id: 'quality', score: 91.4, weightPercent: 35, contribution: 32 },
      { id: 'growth', score: 0, weightPercent: 15, contribution: 0 },
    ]);
  });

  it('its total is scoreReview of all the items, and zero is a filled score', () => {
    const groups = [
      { id: 'a', items: [{ weight: 10, score: 0 }] },
      { id: 'b', items: [{ weight: 10, score: 100 }] },
    ];
    assert.equal(breakdownReview(groups)?.total, scoreReview(groups.flatMap((g) => g.items)));
    assert.equal(breakdownReview(groups)?.total, 10);
  });

  it('leaves out a group with nothing scored, and is undefined when nothing is', () => {
    const partial = breakdownReview([
      { id: 'a', items: [{ weight: 10, score: undefined }] },
      { id: 'b', items: [{ weight: 10, score: 60 }] },
    ]);
    assert.deepEqual(partial?.groups.map((g) => g.id), ['b']);
    assert.equal(partial?.groups[0]?.weightPercent, 10);
    assert.equal(breakdownReview([{ id: 'a', items: [{ weight: 10, score: undefined }] }]), undefined);
    assert.equal(breakdownReview([]), undefined);
  });

  it('rounds each figure at the very end only', () => {
    const result = breakdownReview([
      { id: 'a', items: [{ weight: 7, score: 33 }] },
      { id: 'b', items: [{ weight: 7, score: 33 }] },
    ]);
    assert.deepEqual(result?.groups.map((g) => g.contribution), [2.3, 2.3]); // 2.31 each; total 4.62 → 4.6
    assert.equal(result?.total, 4.6);
  });
});
