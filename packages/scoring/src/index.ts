// @kpi/scoring — the only place the bonus formula lives (INV-4).
// docs/product/01-business-logic.md §5. Pure functions, no I/O.

export const FORMULA_VERSION = 'weighted-v2';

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
 * Σ(weight × score) / 100 over scored items: the weight is the item's share of the
 * bonus in percent and is NOT normalised by the sum of weights (weights summing to
 * less than 100 cap the bonus). Rounded to tenths only at the very end. `undefined`
 * when nothing is scored (no basis for a percentage).
 */
export function scoreReview(items: readonly ScoredItem[]): number | undefined {
  let weighted = 0;
  let scored = 0;
  for (const item of items) {
    if (item.score === undefined) continue;
    weighted += item.weight * item.score;
    scored += 1;
  }
  if (scored === 0) return undefined;
  return Math.round((weighted / 100) * 10) / 10;
}

/** The items of one metric (or any other group) of a review. */
export interface ScoredGroup {
  readonly id: string;
  readonly items: readonly ScoredItem[];
}

export interface GroupBreakdown {
  readonly id: string;
  /** Σ(weight × score) / Σ(weight) inside the group, tenths. */
  readonly score: number;
  /** Σ(weight) of the group's scored items: its share of the bonus at a perfect score, percent, tenths. */
  readonly weightPercent: number;
  /** The group's part of the total: Σ(weight × score) of the group / 100, tenths. */
  readonly contribution: number;
}

export interface ReviewBreakdown {
  /** The same number `scoreReview` gives for all the items. */
  readonly total: number;
  /** In the order given; a group with no scored item is left out (no basis for a score). */
  readonly groups: readonly GroupBreakdown[];
}

const tenths = (value: number): number => Math.round(value * 10) / 10;

/**
 * `scoreReview` with the breakdown a published result shows (business logic §9):
 * a score per group, its share of the weight and its contribution to the total.
 * Everything is rounded to tenths only at the very end, each figure on its own,
 * so the rounded contributions may differ from `total` by a tenth or two.
 * `undefined` when nothing is scored.
 */
export function breakdownReview(groups: readonly ScoredGroup[]): ReviewBreakdown | undefined {
  const sums = groups.map((group) => {
    let weighted = 0;
    let weight = 0;
    for (const item of group.items) {
      if (item.score === undefined) continue;
      weighted += item.weight * item.score;
      weight += item.weight;
    }
    return { id: group.id, weighted, weight };
  });
  const total = scoreReview(groups.flatMap((g) => g.items));
  if (total === undefined) return undefined;
  return {
    total,
    groups: sums
      .filter((g) => g.weight > 0)
      .map((g) => ({
        id: g.id,
        score: tenths(g.weighted / g.weight),
        weightPercent: tenths(g.weight),
        contribution: tenths(g.weighted / 100),
      })),
  };
}
