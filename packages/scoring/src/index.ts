// @kpi/scoring — the only place the bonus formula lives (INV-4).
// docs/product/01-business-logic.md §5. Pure functions, no I/O.

export const FORMULA_VERSION = 'weighted-v1';

/** Metric weights for the S/M/L size of a manual position: 1 ≤ S < M < L ≤ 100. */
export interface MetricWeights {
  readonly s: number;
  readonly m: number;
  readonly l: number;
}

export const DEFAULT_METRIC_WEIGHTS: MetricWeights = { s: 10, m: 15, l: 20 };

export interface ScoredItem {
  readonly weight: number;
  /** `undefined` = not scored yet. Zero IS a filled score (INV-4). */
  readonly score: number | undefined;
}

/** A score is a finite number in 0..100. Zero is a filled value. */
export function isAssessmentScore(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100;
}

/** 1 ≤ S < M < L ≤ 100, all integers. */
export function isMetricWeights(value: MetricWeights): boolean {
  const { s, m, l } = value;
  return [s, m, l].every(Number.isInteger) && s >= 1 && s < m && m < l && l <= 100;
}

/**
 * Σ(weight × score) / Σ(weight) over scored items, rounded to tenths only at the
 * very end. `undefined` when nothing is scored (no basis for a percentage).
 */
export function scoreReview(items: readonly ScoredItem[]): number | undefined {
  let weighted = 0;
  let total = 0;
  for (const item of items) {
    if (item.score === undefined) continue;
    weighted += item.weight * item.score;
    total += item.weight;
  }
  if (total === 0) return undefined;
  return Math.round((weighted / total) * 10) / 10;
}
