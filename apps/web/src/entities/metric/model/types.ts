// Metrics and criteria as `/metrics` answers (`shared/api/generated/metrics`; docs/backend/04-contracts.md §6
// and 02-data-model.md §4). The types come from the generated client: the server is the authority on shapes.
import type { Criterion, Metric, MetricsSummary } from '@/shared/api/generated/metrics';

export type { Criterion, Metric, MetricsSummary };

/** `fixed`: the manager sets the weight; `manual`: the employee adds positions, weight comes from the S/M/L scale. */
export type CriterionKind = Criterion['kind'];

/** Manual criterion: the employee types a title (`free`) or picks a project of the directory (`projects`). */
export type ManualSource = NonNullable<Criterion['source']>;

/** `manual` only: the scale copied at creation; later scale edits do not touch it. */
export type ScaleWeights = NonNullable<Criterion['weights']>;

/** `not_required`: there are `manual` criteria, the weights are not normalised (the formula divides by 100); the sum is information only. */
export type WeightStatus = MetricsSummary['status'];

/** The form's metric fields; `jobTitleIds` empty = the whole team. */
export interface MetricInput {
  title: string;
  description: string;
  jobTitleIds: string[];
}

export type CriterionInput =
  | { kind: 'fixed'; title: string; description: string; weight: number; projectId?: string | null }
  | { kind: 'manual'; title: string; description: string; source: ManualSource };

/** `meta` of 409 `metric.reset_confirmation_required`. */
export interface ResetAffected {
  employees: number;
  reviews: number;
  items: number;
}
