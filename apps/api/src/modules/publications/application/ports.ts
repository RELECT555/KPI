import type { TxScoped } from '../../../platform/unit-of-work/index.js';
import type { DepartmentId, PeriodId, UserId } from '../../../shared/ids/index.js';
import type { EmployeePayload, QuarterPayload } from '../domain/snapshot.js';

/** A stored row of `publication_snapshots`, payload already checked. */
export interface SnapshotRecord<P> {
  formulaVersion: string;
  createdAt: Date;
  payload: P;
}

export interface SnapshotWrite {
  periodId: PeriodId;
  departmentId: DepartmentId;
  formulaVersion: string;
  createdBy: UserId;
  createdAt: Date;
  quarter: QuarterPayload;
  employees: readonly { employeeId: UserId; payload: EmployeePayload }[];
}

/**
 * The snapshots of published quarters. Append-only (a trigger rejects UPDATE and
 * DELETE), so there is no write but `insert`; every read carries the department
 * (INV-1), and the employee's read carries the employee as well (INV-3).
 */
export interface SnapshotRepository extends TxScoped<SnapshotRepository> {
  /** The quarter row and one row per employee, in one call, inside the transaction of the publication. */
  insert(input: SnapshotWrite): Promise<void>;
  findQuarter(departmentId: DepartmentId, periodId: PeriodId): Promise<SnapshotRecord<QuarterPayload> | null>;
  /** The employee's OWN row: `employee_id` is in the query, not in a filter after it. */
  findEmployee(departmentId: DepartmentId, periodId: PeriodId, employeeId: UserId): Promise<SnapshotRecord<EmployeePayload> | null>;
  listEmployees(departmentId: DepartmentId, periodId: PeriodId): Promise<SnapshotRecord<EmployeePayload>[]>;
}
