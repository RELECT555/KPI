import { and, asc, eq, isNotNull, isNull } from 'drizzle-orm';
import { departmentFilter } from '../../../../platform/db/access-scope.js';
import { db, type Database } from '../../../../platform/db/index.js';
import type { Tx } from '../../../../platform/unit-of-work/index.js';
import type { DepartmentId, PeriodId, UserId } from '../../../../shared/ids/index.js';
import type { SnapshotRecord, SnapshotRepository, SnapshotWrite } from '../../application/ports.js';
import type { EmployeePayload, QuarterPayload } from '../../domain/snapshot.js';
import { employeePayloadSchema, quarterPayloadSchema } from './snapshot-payload.js';
import { publicationSnapshots as snapshots } from './tables.js';

const columns = {
  formulaVersion: snapshots.formulaVersion,
  createdAt: snapshots.createdAt,
  payload: snapshots.payload,
};

export class DrizzleSnapshotRepository implements SnapshotRepository {
  constructor(private readonly exec: Database | Tx = db) {}

  withTx(tx: Tx): SnapshotRepository {
    return new DrizzleSnapshotRepository(tx);
  }

  async insert(input: SnapshotWrite): Promise<void> {
    const common = {
      periodId: input.periodId,
      departmentId: input.departmentId,
      formulaVersion: input.formulaVersion,
      createdBy: input.createdBy,
      createdAt: input.createdAt,
    };
    await this.exec.insert(snapshots).values([
      { ...common, employeeId: null, payload: input.quarter },
      ...input.employees.map((e) => ({ ...common, employeeId: e.employeeId, payload: e.payload })),
    ]);
  }

  async findQuarter(departmentId: DepartmentId, periodId: PeriodId): Promise<SnapshotRecord<QuarterPayload> | null> {
    const [row] = await this.exec
      .select(columns)
      .from(snapshots)
      .where(and(eq(snapshots.periodId, periodId), isNull(snapshots.employeeId), departmentFilter(snapshots.departmentId, { departmentId })))
      .limit(1);
    return row ? { ...row, payload: quarterPayloadSchema.parse(row.payload) } : null;
  }

  async findEmployee(
    departmentId: DepartmentId,
    periodId: PeriodId,
    employeeId: UserId,
  ): Promise<SnapshotRecord<EmployeePayload> | null> {
    const [row] = await this.exec
      .select(columns)
      .from(snapshots)
      .where(
        and(
          eq(snapshots.periodId, periodId),
          // INV-3: an employee reads only their own row; the filter is part of the query.
          eq(snapshots.employeeId, employeeId),
          departmentFilter(snapshots.departmentId, { departmentId }),
        ),
      )
      .limit(1);
    return row ? { ...row, payload: employeePayloadSchema.parse(row.payload) } : null;
  }

  async listEmployees(departmentId: DepartmentId, periodId: PeriodId): Promise<SnapshotRecord<EmployeePayload>[]> {
    const rows = await this.exec
      .select(columns)
      .from(snapshots)
      .where(and(eq(snapshots.periodId, periodId), isNotNull(snapshots.employeeId), departmentFilter(snapshots.departmentId, { departmentId })))
      .orderBy(asc(snapshots.id));
    return rows.map((row) => ({ ...row, payload: employeePayloadSchema.parse(row.payload) }));
  }
}
