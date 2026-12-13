// Metrics and criteria as `/metrics` answers (`shared/api/generated/metrics`; docs/backend/04-contracts.md §6
// and 02-data-model.md §4). The types come from the generated client: the server is the authority on shapes.
import type { Criterion, Metric, MetricsSummary } from '@/shared/api/generated/metrics';

export type { Criterion, Metric, MetricsSummary };

/**
 * `manual`: the container of the metric — people add positions to it on the assessment screen, each with a weight from
 * the dictionary. `fixed`: an old criterion whose weight the manager set; it can still be read and deleted, no new one is made.
 */
export type CriterionKind = Criterion['kind'];

/** The type of a metric's criteria: «Текст» (`free`, written by hand) or «Список» (`projects`, picked from the directory). */
export type ManualSource = NonNullable<Criterion['source']>;

/** `not_required`: there are `manual` criteria, the weights are not normalised (the formula divides by 100); the sum is information only. */
export type WeightStatus = MetricsSummary['status'];

/** The form's metric fields; `jobTitleIds` empty = the whole team. */
export interface MetricInput {
  title: string;
  description: string;
  jobTitleIds: string[];
}

export type CriterionInput = { kind: 'manual'; title: string; description: string; source: ManualSource };

/** `meta` of 409 `metric.reset_confirmation_required`. */
export interface ResetAffected {
  employees: number;
  reviews: number;
  items: number;
}
