import { DEFAULT_METRIC_WEIGHTS, isMetricWeights, type MetricWeights } from '@kpi/scoring';
import { ValidationError } from '../../../shared/errors/index.js';
import type { DepartmentId } from '../../../shared/ids/index.js';
import { err, ok, type Result } from '../../../shared/result/index.js';

export interface WeightScale extends MetricWeights {
  readonly id: string;
  readonly departmentId: DepartmentId;
  readonly version: number;
}

/** 10/15/20: what every department starts with. */
export const DEFAULT_WEIGHT_SCALE: MetricWeights = DEFAULT_METRIC_WEIGHTS;

/** `1 ≤ S < M < L ≤ 100` — the rule itself lives in `@kpi/scoring` (INV-4). */
export function validateWeightScale(weights: MetricWeights): Result<MetricWeights, ValidationError> {
  if (!isMetricWeights(weights)) {
    return err(
      new ValidationError('Weights must satisfy 1 ≤ S < M < L ≤ 100', { field: 'weights', rule: 'order' }, 'weight_scale.invalid'),
    );
  }
  return ok({ s: weights.s, m: weights.m, l: weights.l });
}
