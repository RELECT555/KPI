import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { departmentFilter } from '../../../../platform/db/access-scope.js';
import { db, type Database } from '../../../../platform/db/index.js';
import type { Tx } from '../../../../platform/unit-of-work/index.js';
import {
  brand,
  type DepartmentId,
  type JobTitleId,
  type PeriodId,
  type UserId,
} from '../../../../shared/ids/index.js';
import type { PeriodRepository, PublishOutcome } from '../../application/ports.js';
import type { Period, PeriodParticipant, PeriodPlan, Quarter } from '../../domain/period.js';
import { periodParticipants, periods } from './tables.js';

type Row = typeof periods.$inferSelect;

const toDomain = (r: Row): Period => ({
  id: brand<PeriodId>(r.id),
  departmentId: brand<DepartmentId>(r.departmentId),
  year: r.year,
  // `periods_quarter_check` keeps it in 1..4.
  quarter: r.quarter as Quarter,
  title: r.title,
  startsOn: r.startsOn,
  endsOn: r.endsOn,
  deadlineOn: r.deadlineOn,
  status: r.status,
  publishedAt: r.publishedAt,
  version: r.version,
});

export class DrizzlePeriodRepository implements PeriodRepository {
  constructor(private readonly exec: Database | Tx = db) {}

  withTx(tx: Tx): PeriodRepository {
    return new DrizzlePeriodRepository(tx);
  }

  async listInDepartment(departmentId: DepartmentId): Promise<Period[]> {
    const rows = await this.exec
      .select()
      .from(periods)
      .where(departmentFilter(periods.departmentId, { departmentId }))
      .orderBy(desc(periods.year), desc(periods.quarter));
    return rows.map(toDomain);
  }

  async findInDepartment(departmentId: DepartmentId, id: PeriodId): Promise<Period | null> {
    const [row] = await this.exec
      .select()
      .from(periods)
      .where(and(eq(periods.id, id), departmentFilter(periods.departmentId, { departmentId })))
      .limit(1);
    return row ? toDomain(row) : null;
  }

  async currentInDepartment(departmentId: DepartmentId): Promise<Period | null> {
    // 'active' sorts before 'published'; within one status the newest first.
    const [row] = await this.exec
      .select()
      .from(periods)
      .where(departmentFilter(periods.departmentId, { departmentId }))
      .orderBy(asc(periods.status), desc(periods.year), desc(periods.quarter))
      .limit(1);
    return row ? toDomain(row) : null;
  }

  async hasActive(departmentId: DepartmentId): Promise<boolean> {
    const rows = await this.exec
      .select({ id: periods.id })
      .from(periods)
      .where(and(departmentFilter(periods.departmentId, { departmentId }), eq(periods.status, 'active')))
      .limit(1);
    return rows.length > 0;
  }

  async yearQuarterTaken(departmentId: DepartmentId, year: number, quarter: number): Promise<boolean> {
    const rows = await this.exec
      .select({ id: periods.id })
      .from(periods)
      .where(
        and(departmentFilter(periods.departmentId, { departmentId }), eq(periods.year, year), eq(periods.quarter, quarter)),
      )
      .limit(1);
    return rows.length > 0;
  }

  async insert(input: { id: PeriodId; departmentId: DepartmentId; plan: PeriodPlan; now: Date }): Promise<Period | null> {
    // No conflict target: either unique index (the quarter, the active slot) refuses.
    const [row] = await this.exec
      .insert(periods)
      .values({
        id: input.id,
        departmentId: input.departmentId,
        year: input.plan.year,
        quarter: input.plan.quarter,
        title: input.plan.title,
        startsOn: input.plan.startsOn,
        endsOn: input.plan.endsOn,
        deadlineOn: input.plan.deadlineOn,
        createdAt: input.now,
        updatedAt: input.now,
      })
      .onConflictDoNothing()
      .returning();
    return row ? toDomain(row) : null;
  }

  async insertParticipants(periodId: PeriodId, participants: readonly PeriodParticipant[], now: Date): Promise<void> {
    if (participants.length === 0) return;
    await this.exec
      .insert(periodParticipants)
      .values(participants.map((p) => ({ periodId, employeeId: p.employeeId, jobTitleId: p.jobTitleId, addedAt: now })));
  }

  async listParticipants(departmentId: DepartmentId, periodId: PeriodId): Promise<PeriodParticipant[]> {
    // `period_participants` has no `department_id`: filtered through the parent, in the same query (INV-1).
    const rows = await this.exec
      .select({ employeeId: periodParticipants.employeeId, jobTitleId: periodParticipants.jobTitleId })
      .from(periodParticipants)
      .innerJoin(periods, eq(periods.id, periodParticipants.periodId))
      .where(and(eq(periods.id, periodId), departmentFilter(periods.departmentId, { departmentId })))
      .orderBy(asc(periodParticipants.employeeId));
    return rows.map((r) => ({ employeeId: brand<UserId>(r.employeeId), jobTitleId: brand<JobTitleId>(r.jobTitleId) }));
  }

  async settingsAreWritable(departmentId: DepartmentId): Promise<boolean> {
    const active = await this.exec
      .select({ id: periods.id })
      .from(periods)
      .where(and(departmentFilter(periods.departmentId, { departmentId }), eq(periods.status, 'active')))
      .limit(1)
      .for('share');
    if (active.length > 0) return true;
    // No active quarter: closed only if one has been published (the latest is then published).
    const published = await this.exec
      .select({ id: periods.id })
      .from(periods)
      .where(and(departmentFilter(periods.departmentId, { departmentId }), eq(periods.status, 'published')))
      .limit(1);
    return published.length === 0;
  }

  async lockInDepartment(departmentId: DepartmentId, id: PeriodId, mode: 'share' | 'update'): Promise<Period | null> {
    const [row] = await this.exec
      .select()
      .from(periods)
      .where(and(eq(periods.id, id), departmentFilter(periods.departmentId, { departmentId })))
      .limit(1)
      .for(mode);
    return row ? toDomain(row) : null;
  }

  async markPublished(id: PeriodId, input: { version: number; publishedBy: UserId; now: Date }): Promise<PublishOutcome> {
    const [row] = await this.exec
      .update(periods)
      .set({
        status: 'published',
        publishedAt: input.now,
        publishedBy: input.publishedBy,
        version: sql`${periods.version} + 1`,
        updatedAt: input.now,
      })
      .where(and(eq(periods.id, id), eq(periods.version, input.version), eq(periods.status, 'active')))
      .returning();
    if (row) return { kind: 'published', period: toDomain(row) };
    const [current] = await this.exec.select({ version: periods.version }).from(periods).where(eq(periods.id, id)).limit(1);
    return { kind: 'stale', currentVersion: current?.version ?? input.version };
  }

  async lockActive(departmentId: DepartmentId): Promise<Period | null> {
    const [row] = await this.exec
      .select()
      .from(periods)
      .where(and(departmentFilter(periods.departmentId, { departmentId }), eq(periods.status, 'active')))
      .limit(1)
      .for('share');
    return row ? toDomain(row) : null;
  }

  async setParticipantJobTitle(periodId: PeriodId, employeeId: UserId, jobTitleId: JobTitleId): Promise<boolean> {
    // The quarter row is the caller's lock, taken in `lockActive`: the roster of a published quarter is never touched.
    const rows = await this.exec
      .update(periodParticipants)
      .set({ jobTitleId })
      .where(and(eq(periodParticipants.periodId, periodId), eq(periodParticipants.employeeId, employeeId)))
      .returning({ employeeId: periodParticipants.employeeId });
    return rows.length > 0;
  }
}
