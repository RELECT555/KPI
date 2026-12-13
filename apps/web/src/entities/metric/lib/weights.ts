import type { Criterion, Metric } from '../model/types';

/** `fixed` weight of an old criterion, or 0 for a manual one (a position takes its weight from the dictionary). */
export const fixedWeightOf = (criterion: Criterion): number =>
  criterion.kind === 'fixed' ? (criterion.weight ?? 0) : 0;

/** Σ of `fixed` weights of one metric, for display next to the metric. Not the bonus formula (INV-4). */
export function fixedTotalOf(metric: Pick<Metric, 'criteria'>): number {
  return metric.criteria.reduce((sum, c) => sum + fixedWeightOf(c), 0);
}

/** Weights are entered with up to 3 decimals (numeric(6,3)); show without trailing zeros. */
export const formatWeight = (value: number, locale?: string): string =>
  new Intl.NumberFormat(locale, { maximumFractionDigits: 3 }).format(value);
