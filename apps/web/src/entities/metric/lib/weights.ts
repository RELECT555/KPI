import type { Criterion, Metric } from '../model/types';

/** `fixed` weight of a criterion, or 0 for a manual one (its weight comes from the S/M/L scale). */
export const fixedWeightOf = (criterion: Criterion): number =>
  criterion.kind === 'fixed' ? (criterion.weight ?? 0) : 0;

/** Σ of `fixed` weights of one metric, for display next to the metric. Not the bonus formula (INV-4). */
export function fixedTotalOf(metric: Pick<Metric, 'criteria'>): number {
  return metric.criteria.reduce((sum, c) => sum + fixedWeightOf(c), 0);
}

/** Weights are entered with up to 3 decimals (numeric(6,3)); show without trailing zeros. */
export const formatWeight = (value: number, locale?: string): string =>
  new Intl.NumberFormat(locale, { maximumFractionDigits: 3 }).format(value);

const MAX_WEIGHT_DECIMALS = 3;

/** A weight as typed by a person: a comma is a decimal separator too. */
export const parseWeight = (raw: string): number => Number(raw.trim().replace(',', '.'));

const decimalsOf = (n: number): number => (String(n).split('.')[1] ?? '').length;

export type WeightError = 'weight_required' | 'weight_range' | 'weight_precision';

/** Why a typed fixed weight is not acceptable (1..100, at most 3 decimals), or `undefined` when it is. */
export function weightErrorOf(raw: string): WeightError | undefined {
  const weight = parseWeight(raw);
  if (raw.trim() === '' || !Number.isFinite(weight)) return 'weight_required';
  if (weight < 1 || weight > 100) return 'weight_range';
  if (decimalsOf(weight) > MAX_WEIGHT_DECIMALS) return 'weight_precision';
  return undefined;
}
