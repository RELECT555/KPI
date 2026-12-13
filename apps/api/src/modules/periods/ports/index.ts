import type { DomainError } from '../../../shared/errors/index.js';
import type { DepartmentId, JobTitleId, PeriodId, UserId } from '../../../shared/ids/index.js';
import type { Result } from '../../../shared/result/index.js';
import type { DepartmentLockGuard } from '../../../platform/extensions/index.js';
import type { Tx } from '../../../platform/unit-of-work/index.js';

// Public surface of `periods` for modules that list it in `deps`
// (docs/architecture/module-graph.json). Narrow, named by need; DTOs, not
// domain objects.

/**
 * The key of reading the quarters of one's department. Declared by `periods`,
 * checked here and by `metrics` (which depends on this module), like `user.manage`.
 */
export const PERIOD_READ = 'period.read';

export interface PeriodDto {
  id: PeriodId;
  departmentId: DepartmentId;
  year: number;
  quarter: 1 | 2 | 3 | 4;
  title: string;
  startsOn: string;
  endsOn: string;
  deadlineOn: string;
  status: 'active' | 'published';
  /** When it was published; `null` while active. */
  publishedAt: Date | null;
  version: number;
  /** The quarter predates metric plans: an employee's metrics follow the job title, they are not chosen per review. */
  legacyMetricPlan: boolean;
}

export interface PeriodParticipantDto {
  employeeId: UserId;
  jobTitleId: JobTitleId;
}

/** Reads, always inside one department (INV-1). `null` = unknown or foreign: one answer. */
export interface ReadPeriods {
  find(departmentId: DepartmentId, id: PeriodId): Promise<PeriodDto | null>;
  /** The active quarter, else the latest published one. */
  current(departmentId: DepartmentId): Promise<PeriodDto | null>;
  /** The roster fixed when the quarter was created. */
  participants(departmentId: DepartmentId, id: PeriodId): Promise<PeriodParticipantDto[]>;
}

/**
 * INV-2 for the SETTINGS of a department (metrics, criteria): refused with
 * `period.locked` when the department has no active quarter and its latest one
 * is published. Takes a shared lock on the active quarter, so it serializes
 * with a publication in flight.
 */
export type PeriodGate = DepartmentLockGuard;

/**
 * INV-2 for writes INTO a quarter (reviews, publication). Every method locks
 * the quarter row, so the writes of one quarter and its publication take turns.
 */
export interface PeriodWrites {
  /** Shared lock on the quarter; `period.not_found` (foreign = unknown), `period.locked` once published. */
  lockForWriteInTx(tx: Tx, departmentId: DepartmentId, periodId: PeriodId): Promise<Result<PeriodDto, DomainError>>;
  /**
   * Publication, step "status": exclusive lock, then `active → published`
   * (`period.already_published`, `period.version_conflict`). The caller (the
   * publication) has written its snapshot in the same transaction.
   */
  markPublishedInTx(
    tx: Tx,
    input: { departmentId: DepartmentId; periodId: PeriodId; version: number; publishedBy: UserId; now: Date },
  ): Promise<Result<PeriodDto, DomainError>>;
}
