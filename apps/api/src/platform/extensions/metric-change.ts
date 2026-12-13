import type { DepartmentId, JobTitleId, PeriodId } from '../../shared/ids/index.js';
import type { Tx } from '../unit-of-work/index.js';

// Extension point `MetricChangeListener` (docs/architecture/03-modularity.md §4,
// INV-8): `metrics` says WHICH answers a change invalidates; `reviews` (phase 6)
// knows how many that is and how to drop them. Interfaces only, no domain types.

/** Which employees of the department a reset is about, by job title (`users.job_title_id` of the participant). */
export type EmployeeSelection =
  | { kind: 'all' }
  | { kind: 'only'; jobTitleIds: readonly JobTitleId[] }
  | { kind: 'except'; jobTitleIds: readonly JobTitleId[] };

/**
 * What a change to a metric invalidates. The listener works on the ACTIVE quarter
 * of the department only: a published one is immutable (INV-2) and a department
 * with a published latest quarter refuses the change before it gets here.
 */
export interface MetricResetScope {
  departmentId: DepartmentId;
  metricId: string;
  /** Criteria whose answers go; `null` = every criterion of the metric. */
  criterionIds: readonly string[] | null;
  /** Participants affected. The reviews of these employees go back to `draft`, their answers to the criteria above are dropped. */
  employees: EmployeeSelection;
}

/** `meta.affected` of `metric.reset_confirmation_required`. */
export interface ResetImpact {
  employees: number;
  reviews: number;
  items: number;
}

export interface MetricChangeListener {
  /** Read-only: what `applyResetInTx` would reset. All zeros = nothing to confirm. */
  previewResetInTx(tx: Tx, scope: MetricResetScope): Promise<ResetImpact>;
  /** Drops the answers and moves the reviews to `draft`, in the transaction of the change; returns what it did. */
  applyResetInTx(tx: Tx, scope: MetricResetScope): Promise<ResetImpact>;
}

/** Review resets caused by changing a quarter's metric membership. */
export interface PeriodPlanChange {
  departmentId: DepartmentId;
  periodId: PeriodId;
  /** The metrics whose membership changed (added or removed). */
  metrics: readonly { id: string; jobTitleIds: readonly JobTitleId[] }[];
  /** Ids among `metrics` that left the plan. */
  removedIds: readonly string[];
  /** The plan after the change. */
  plan: readonly string[];
  /** The quarter had no plan until now (it followed the job title): its reviews get their metrics chosen now. */
  converted: boolean;
}
export interface PeriodPlanChangeListener {
  previewInTx(tx: Tx, change: PeriodPlanChange): Promise<ResetImpact>;
  applyInTx(tx: Tx, change: PeriodPlanChange): Promise<ResetImpact>;
}
