// DEFERRED: hand-written until the api serves these operations; then the types
// come from `shared/api/generated/metrics` (`npm run codegen-api`). Shapes follow
// docs/backend/04-contracts.md (§6 metrics) and 02-data-model.md §4.

/** `fixed`: the manager sets the weight; `manual`: the employee adds positions, weight comes from the S/M/L scale. */
export type CriterionKind = 'fixed' | 'manual';

/** Manual criterion: the employee types a title (`free`) or picks a project of the directory (`projects`). */
export type ManualSource = 'free' | 'projects';

export interface ScaleWeights {
  s: number;
  m: number;
  l: number;
}

export interface Criterion {
  id: string;
  metricId: string;
  kind: CriterionKind;
  title: string;
  description: string;
  /** Order inside the metric (0-based). */
  position: number;
  /** `fixed` only: weight in percent, 1..100. */
  weight?: number | null;
  /** `fixed` only: optional reference to a project; it carries no weight. */
  projectId?: string | null;
  /** `manual` only. */
  source?: ManualSource | null;
  /** `manual` only: the scale copied at creation; later scale edits do not touch it. */
  weights?: ScaleWeights | null;
  version: number;
}

export interface Metric {
  id: string;
  title: string;
  description: string;
  /** Empty = the whole team. */
  jobTitleIds: string[];
  criteria: Criterion[];
  version: number;
}

export type WeightStatus = 'exact' | 'under' | 'over';

export interface MetricsSummary {
  /** Sum of `fixed` weights, percent. */
  fixedTotal: number;
  /** `100 - fixedTotal`; negative when over. */
  remaining: number;
  status: WeightStatus;
  /** With a `manual` criterion weights are normalised: 100 % is not required. */
  hasManual: boolean;
}

export interface MetricInput {
  title: string;
  description: string;
  jobTitleIds: string[];
}

export type CriterionInput =
  | { kind: 'fixed'; title: string; description: string; weight: number; projectId?: string | null }
  | { kind: 'manual'; title: string; description: string; source: ManualSource };

/** Body fields of a write that may reset answers (INV-8). */
export interface ResetFlag {
  confirmReset?: boolean;
}

/** `meta` of 409 `metric.reset_confirmation_required`. */
export interface ResetAffected {
  employees: number;
  reviews: number;
  items: number;
}
