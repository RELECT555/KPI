import type { TxScoped } from '../../../platform/unit-of-work/index.js';
import type { DepartmentId, PeriodId, UserId } from '../../../shared/ids/index.js';
import type { Period, PeriodParticipant, PeriodPlan } from '../domain/period.js';

export type PublishOutcome = { kind: 'published'; period: Period } | { kind: 'stale'; currentVersion: number };

export interface PeriodRepository extends TxScoped<PeriodRepository> {
  /** Newest first (year, then quarter, descending). */
  listInDepartment(departmentId: DepartmentId): Promise<Period[]>;
  findInDepartment(departmentId: DepartmentId, id: PeriodId): Promise<Period | null>;
  /** The active quarter, else the latest published one. */
  currentInDepartment(departmentId: DepartmentId): Promise<Period | null>;
  hasActive(departmentId: DepartmentId): Promise<boolean>;
  yearQuarterTaken(departmentId: DepartmentId, year: number, quarter: number): Promise<boolean>;
  /** `null` when a unique index refused it (the quarter exists or the active slot is taken). */
  insert(input: { id: PeriodId; departmentId: DepartmentId; plan: PeriodPlan; now: Date }): Promise<Period | null>;
  insertParticipants(periodId: PeriodId, participants: readonly PeriodParticipant[], now: Date): Promise<void>;
  listParticipants(departmentId: DepartmentId, periodId: PeriodId): Promise<PeriodParticipant[]>;
  /**
   * Is the department's settings area open? Takes a shared lock on its active
   * quarter (if any) first, so a publication in flight is waited for.
   */
  settingsAreWritable(departmentId: DepartmentId): Promise<boolean>;
  /** Locks the row (`share` for a write into it, `update` for its publication). */
  lockInDepartment(departmentId: DepartmentId, id: PeriodId, mode: 'share' | 'update'): Promise<Period | null>;
  markPublished(id: PeriodId, input: { version: number; publishedBy: UserId; now: Date }): Promise<PublishOutcome>;
}
