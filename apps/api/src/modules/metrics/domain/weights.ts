// The "weights add up" figure of business logic §4.2 / Q-K2. It is NOT a publication
// condition any more (a weight is the percent of an S/M/L size and the share of the bonus):
// the summary is information only. The formula itself is `@kpi/scoring` (Σ(weight × score) / 100).

export const WEIGHT_TOTAL = 100;
/** Tolerance 0.001, worked in integer thousandths so that 33.333 × 3 does not trip on float noise. */
const MILLI = 1000;
export const WEIGHT_TOLERANCE_MILLI = 1;

export type WeightsStatus =
  /** Only `fixed` criteria and they add up to 100. */
  | 'distributed'
  /** Only `fixed` criteria, less than 100 so far. */
  | 'remaining'
  /** Only `fixed` criteria, more than 100. */
  | 'exceeded'
  /** There are `manual` criteria: weights are normalised, no 100% is required. */
  | 'not_required';

export interface WeightsSummary {
  fixedCount: number;
  manualCount: number;
  /** Σ of the weights of `fixed` criteria, percent. */
  fixedWeightTotal: number;
  /** How much is left to 100; 0 once reached. */
  remaining: number;
  /** How much is over 100; 0 until exceeded. */
  excess: number;
  status: WeightsStatus;
}

/** The only fields of a criterion the rule looks at. */
export type WeighedCriterion = { kind: 'fixed'; weight: number } | { kind: 'manual' };

export function summarizeWeights(criteria: readonly WeighedCriterion[]): WeightsSummary {
  let fixedCount = 0;
  let manualCount = 0;
  let milli = 0;
  for (const c of criteria) {
    if (c.kind === 'manual') manualCount += 1;
    else {
      fixedCount += 1;
      milli += Math.round(c.weight * MILLI);
    }
  }
  const gap = WEIGHT_TOTAL * MILLI - milli;
  const reached = Math.abs(gap) <= WEIGHT_TOLERANCE_MILLI;
  const status: WeightsStatus =
    manualCount > 0 ? 'not_required' : reached ? 'distributed' : gap > 0 ? 'remaining' : 'exceeded';
  return {
    fixedCount,
    manualCount,
    fixedWeightTotal: milli / MILLI,
    remaining: reached || gap < 0 ? 0 : gap / MILLI,
    excess: reached || gap > 0 ? 0 : -gap / MILLI,
    status,
  };
}
