import type { TxScoped } from '../../../platform/unit-of-work/index.js';
import type { DepartmentId, JobTitleId, MetricId, PeriodId, UserId } from '../../../shared/ids/index.js';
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
  /** null means the legacy catalog-wide plan; an empty array is an empty plan. */
  metricPlan(departmentId: DepartmentId, periodId: PeriodId): Promise<MetricId[] | null>;
  /** Called with an exclusive period lock and the version already checked. */
  replaceMetricPlan(periodId: PeriodId, metricIds: readonly MetricId[], now: Date): Promise<number>;
  /**
   * Is the department's settings area open? Takes a shared lock on its active
   * quarter (if any) first, so a publication in flight is waited for.
   */
  settingsAreWritable(departmentId: DepartmentId): Promise<boolean>;
  /** Locks the row (`share` for a write into it, `update` for its publication). */
  lockInDepartment(departmentId: DepartmentId, id: PeriodId, mode: 'share' | 'update'): Promise<Period | null>;
  markPublished(id: PeriodId, input: { version: number; publishedBy: UserId; now: Date }): Promise<PublishOutcome>;
  /**
   * The department's active quarter under a shared lock (it waits for a publication in flight, and
   * then no longer sees the quarter as active); `null` when there is none.
   */
  lockActive(departmentId: DepartmentId): Promise<Period | null>;
  /** Moves a participant of the quarter to another job title; `false` = the employee is not a participant. */
  setParticipantJobTitle(periodId: PeriodId, employeeId: UserId, jobTitleId: JobTitleId): Promise<boolean>;
}
