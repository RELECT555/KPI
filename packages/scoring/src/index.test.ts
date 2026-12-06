import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { breakdownReview, DEFAULT_METRIC_WEIGHTS, isAssessmentScore, isMetricWeights, scoreReview } from './index.js';

describe('scoreReview', () => {
  it('weights 15 and 20, scores 80 and 100 → 91.4', () => {
    assert.equal(scoreReview([{ weight: 15, score: 80 }, { weight: 20, score: 100 }]), 91.4);
  });

  it('four items of 15, all 80 → 80', () => {
    assert.equal(scoreReview(Array.from({ length: 4 }, () => ({ weight: 15, score: 80 }))), 80);
  });

  it('zero is a filled score', () => {
    assert.equal(scoreReview([{ weight: 10, score: 0 }, { weight: 10, score: 100 }]), 50);
  });

  it('skips unscored items and returns undefined when none are scored', () => {
    assert.equal(scoreReview([{ weight: 10, score: undefined }, { weight: 10, score: 60 }]), 60);
    assert.equal(scoreReview([{ weight: 10, score: undefined }]), undefined);
    assert.equal(scoreReview([]), undefined);
  });

  it('does not require weights to sum to 100', () => {
    assert.equal(scoreReview([{ weight: 1, score: 90 }]), 90);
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
  it('splits the total into scores, shares and contributions per group', () => {
    const result = breakdownReview([
      { id: 'quality', items: [{ weight: 15, score: 80 }, { weight: 20, score: 100 }] },
      { id: 'growth', items: [{ weight: 15, score: 0 }] },
    ]);
    assert.ok(result);
    assert.equal(result.total, 64); // (15·80 + 20·100 + 15·0) / 50
    assert.deepEqual(result.groups, [
      { id: 'quality', score: 91.4, weightPercent: 70, contribution: 64 },
      { id: 'growth', score: 0, weightPercent: 30, contribution: 0 },
    ]);
  });

  it('its total is scoreReview of all the items, and zero is a filled score', () => {
    const groups = [
      { id: 'a', items: [{ weight: 10, score: 0 }] },
      { id: 'b', items: [{ weight: 10, score: 100 }] },
    ];
    assert.equal(breakdownReview(groups)?.total, scoreReview(groups.flatMap((g) => g.items)));
    assert.equal(breakdownReview(groups)?.total, 50);
  });

  it('leaves out a group with nothing scored, and is undefined when nothing is', () => {
    const partial = breakdownReview([
      { id: 'a', items: [{ weight: 10, score: undefined }] },
      { id: 'b', items: [{ weight: 10, score: 60 }] },
    ]);
    assert.deepEqual(partial?.groups.map((g) => g.id), ['b']);
    assert.equal(partial?.groups[0]?.weightPercent, 100);
    assert.equal(breakdownReview([{ id: 'a', items: [{ weight: 10, score: undefined }] }]), undefined);
    assert.equal(breakdownReview([]), undefined);
  });

  it('rounds each figure at the very end only', () => {
    const result = breakdownReview([
      { id: 'a', items: [{ weight: 1, score: 100 }] },
      { id: 'b', items: [{ weight: 2, score: 100 }] },
    ]);
    assert.deepEqual(result?.groups.map((g) => [g.weightPercent, g.contribution]), [[33.3, 33.3], [66.7, 66.7]]);
  });
});
