import type { TxScoped } from '../../../platform/unit-of-work/index.js';
import type { ResetImpact } from '../../../platform/extensions/index.js';
import type { CriterionId, DepartmentId, PeriodId, ReviewId, UserId } from '../../../shared/ids/index.js';
import type { ItemWrite } from '../domain/self-save.js';
import type { AnswerRow, ReviewStatus, ScoredRow } from '../domain/sheet.js';

/** The columns of a review the MANAGER sees. */
export interface ReviewHeader {
  id: ReviewId;
  periodId: PeriodId;
  employeeId: UserId;
  departmentId: DepartmentId;
  status: ReviewStatus;
  selfComment: string;
  managerComment: string;
  returnComment: string | null;
  submittedAt: Date | null;
  reviewedAt: Date | null;
  version: number;
}

/** What an EMPLOYEE may get of a review: no manager comment (INV-3). The type is the guarantee: the reader does not select the column. */
export type EmployeeReviewHeader = Omit<ReviewHeader, 'managerComment'>;

export interface ManagerReviewRecord {
  header: ReviewHeader;
  items: ScoredRow[];
  /** Metrics the manager chose for this employee. Authoritative only in a quarter with a metric plan. */
  metricIds: readonly string[];
}

/** A review as an employee may read it: rows without `managerScore`, a header without `managerComment` (INV-3). */
export interface EmployeeReviewRecord {
  header: EmployeeReviewHeader;
  items: AnswerRow[];
  metricIds: readonly string[];
}

export interface ReviewPatch {
  status?: ReviewStatus;
  selfComment?: string;
  managerComment?: string;
  returnComment?: string | null;
  submittedAt?: Date | null;
  reviewedAt?: Date | null;
}

export type ReviewWrite = { kind: 'written'; version: number } | { kind: 'stale'; currentVersion: number } | { kind: 'missing' };

/** The employees of the active quarter a metric reset is about, and the criteria whose answers go. */
export interface ResetTarget {
  departmentId: DepartmentId;
  periodId: PeriodId;
  employeeIds: readonly UserId[];
  /** Criteria whose rows are deleted. */
  criterionIds: readonly CriterionId[];
}

export interface ReviewRepository extends TxScoped<ReviewRepository> {
  // --- reads for an employee: only columns an employee may see (INV-3) --------
  findForEmployee(
    departmentId: DepartmentId,
    employeeId: UserId,
    key: { id: ReviewId } | { periodId: PeriodId },
  ): Promise<EmployeeReviewRecord | null>;

  // --- reads for a manager -----------------------------------------------------
  findInDepartment(departmentId: DepartmentId, id: ReviewId): Promise<ManagerReviewRecord | null>;
  /** Every review of the quarter, with its rows. */
  listInPeriod(departmentId: DepartmentId, periodId: PeriodId): Promise<ManagerReviewRecord[]>;

  // --- writes ------------------------------------------------------------------
  /** The quarter of a review, unlocked: the use-case needs it to lock the quarter BEFORE the review (lock order). `owner` limits to one employee's own. */
  findPeriodOf(departmentId: DepartmentId, id: ReviewId, owner?: UserId): Promise<PeriodId | null>;
  /** `FOR UPDATE` on the review, then its rows. `owner` limits to one employee's own review. */
  lockInDepartment(departmentId: DepartmentId, id: ReviewId, owner?: UserId): Promise<ManagerReviewRecord | null>;
  /** `version = expected` or nothing; bumps the version. */
  update(id: ReviewId, patch: ReviewPatch, version: number, now: Date): Promise<ReviewWrite>;
  /**
   * Stores the rows (insert or update by id) and deletes the others. Returns the
   * ids that could not be stored because they belong to another review or
   * criterion; the use-case turns that into `review.item_invalid`.
   */
  applyItems(reviewId: ReviewId, upserts: readonly ItemWrite[], deleteIds: readonly string[], now: Date): Promise<{ rejected: string[] }>;
  /** Clears `manager_score` of every row of the review; returns how many were set. */
  clearManagerScores(reviewId: ReviewId, now: Date): Promise<number>;
  /** An empty `draft` review per employee; one that exists is left alone. */
  insertEmpty(input: { periodId: PeriodId; departmentId: DepartmentId; reviews: readonly { id: ReviewId; employeeId: UserId }[]; now: Date }): Promise<void>;

  // --- the metrics chosen per employee ----------------------------------------
  /** Replaces the metrics of one review. */
  setMetrics(reviewId: ReviewId, metricIds: readonly string[]): Promise<void>;
  /** Fills the chosen metrics of many reviews of a quarter at once (the quarter has just got a plan); existing rows stay. */
  addMetrics(periodId: PeriodId, assignments: readonly { employeeId: UserId; metricIds: readonly string[] }[]): Promise<void>;
  /** Which employees of the quarter hold which of the metrics. */
  holdersOf(departmentId: DepartmentId, periodId: PeriodId, metricIds: readonly string[]): Promise<{ employeeId: UserId; metricId: string }[]>;
  /** The metrics leave every review of the quarter (they left the quarter's plan). */
  dropMetrics(periodId: PeriodId, metricIds: readonly string[]): Promise<void>;

  // --- INV-8: resets of the active quarter ------------------------------------
  /** Reviews that a metric reset touches (a row of the criteria, or beyond `draft`) and the rows it would drop. Writes nothing. */
  previewAnswerReset(target: ResetTarget): Promise<ResetImpact>;
  /** Drops the rows of the criteria and sends those reviews back to `draft` (comments stay). */
  applyAnswerReset(target: ResetTarget, now: Date): Promise<ResetImpact>;
  /** Reviews of one employee that a job-title change touches: manager scores, or a status beyond `draft`. Writes nothing. */
  previewScoreReset(departmentId: DepartmentId, periodId: PeriodId, employeeId: UserId): Promise<ResetImpact>;
  /** Clears the manager's scores of the employee and sends the review back to `draft` (comments and the employee's answers stay). */
  applyScoreReset(departmentId: DepartmentId, periodId: PeriodId, employeeId: UserId, now: Date): Promise<ResetImpact>;
}
