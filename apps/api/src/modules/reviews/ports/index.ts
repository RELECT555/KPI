import type { Tx } from '../../../platform/unit-of-work/index.js';
import type { CriterionId, DepartmentId, JobTitleId, MetricId, PeriodId, ProjectId, ReviewId, UserId } from '../../../shared/ids/index.js';

// Public surface of `reviews` for modules that list it in `deps`
// (docs/architecture/module-graph.json). Narrow, named by need; DTOs, not
// domain objects.

export interface PublicationItemDto {
  /** Id of the stored row; a fixed criterion nobody answered has a deterministic one. */
  itemId: string;
  criterionId: CriterionId;
  metricId: MetricId;
  criterionTitle: string;
  kind: 'fixed' | 'manual';
  /** Name of a manual position (`free`); `null` for a fixed criterion. */
  title: string | null;
  projectId: ProjectId | null;
  size: 'S' | 'M' | 'L' | null;
  /** Weight in the formula: the percent of a fixed criterion, S/M/L of a manual position, 0 for an unfinished one. */
  weight: number;
  /** Takes part in the formula (a fixed criterion, or a complete manual position). */
  counted: boolean;
  selfScore: number | null;
  managerScore: number | null;
}

export interface ReviewForPublicationDto {
  reviewId: ReviewId;
  employeeId: UserId;
  /** The job title in the quarter. */
  jobTitleId: JobTitleId;
  status: 'draft' | 'submitted' | 'reviewed';
  version: number;
  selfComment: string;
  managerComment: string;
  /** The employee has at least one metric assigned. */
  hasAssignedMetrics: boolean;
  items: PublicationItemDto[];
  /** Every counted item has a manager score and there is at least one: the readiness rule 7, scores half. */
  scoresComplete: boolean;
  /** Every assigned criterion answered by the employee, every position complete: the readiness rule 7, self-assessment half (needed for manual criteria). */
  selfComplete: boolean;
  /** The bonus percent by the manager's scores (`@kpi/scoring`); `null` when nothing is scored. */
  percent: number | null;
}

/**
 * Every review of a quarter with the weights of its items already worked out,
 * for the readiness check and the snapshot of a publication (04-contracts §3).
 * Read inside the transaction of the publication, after it has locked the quarter.
 */
export interface ReadReviewsForPublication {
  listForPeriodInTx(tx: Tx, departmentId: DepartmentId, periodId: PeriodId): Promise<ReviewForPublicationDto[]>;
}
