import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DEFAULT_METRIC_WEIGHTS, isAssessmentScore, isMetricWeights, scoreReview } from './index.js';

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
