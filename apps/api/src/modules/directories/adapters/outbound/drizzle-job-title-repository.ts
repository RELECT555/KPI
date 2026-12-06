import { and, asc, eq, sql } from 'drizzle-orm';
import { departmentFilter } from '../../../../platform/db/access-scope.js';
import { FOREIGN_KEY_VIOLATION, pgErrorCode, UNIQUE_VIOLATION } from '../../../../platform/db/errors.js';
import { db, type Database } from '../../../../platform/db/index.js';
import type { Tx } from '../../../../platform/unit-of-work/index.js';
import { brand, type DepartmentId, type JobTitleId } from '../../../../shared/ids/index.js';
import type { JobTitleDelete, JobTitleRepository, JobTitleUpdate } from '../../application/ports.js';
import type { JobTitle } from '../../domain/job-title.js';
import type { JobTitleDto, ReadJobTitles } from '../../ports/index.js';
import { jobTitles } from './tables.js';

type Row = typeof jobTitles.$inferSelect;

const toDomain = (r: Row): JobTitle => ({
  id: brand<JobTitleId>(r.id),
  departmentId: brand<DepartmentId>(r.departmentId),
  name: r.name,
  version: r.version,
});

export class DrizzleJobTitleRepository implements JobTitleRepository, ReadJobTitles {
  constructor(private readonly exec: Database | Tx = db) {}

  withTx(tx: Tx): JobTitleRepository {
    return new DrizzleJobTitleRepository(tx);
  }

  async listInDepartment(departmentId: DepartmentId): Promise<JobTitle[]> {
    const rows = await this.exec
      .select()
      .from(jobTitles)
      .where(departmentFilter(jobTitles.departmentId, { departmentId }))
      .orderBy(asc(sql`lower(${jobTitles.name})`), asc(jobTitles.id));
    return rows.map(toDomain);
  }

  async findInDepartment(departmentId: DepartmentId, id: JobTitleId): Promise<JobTitle | null> {
    const [row] = await this.exec
      .select()
      .from(jobTitles)
      .where(and(eq(jobTitles.id, id), departmentFilter(jobTitles.departmentId, { departmentId })))
      .limit(1);
    return row ? toDomain(row) : null;
  }

  async findAnyDepartment(id: JobTitleId): Promise<JobTitle | null> {
    const [row] = await this.exec.select().from(jobTitles).where(eq(jobTitles.id, id)).limit(1);
    return row ? toDomain(row) : null;
  }

  async find(departmentId: DepartmentId, id: JobTitleId): Promise<JobTitleDto | null> {
    const found = await this.findInDepartment(departmentId, id);
    return found ? { id: found.id, departmentId: found.departmentId, name: found.name } : null;
  }

  async insert(input: { id: JobTitleId; departmentId: DepartmentId; name: string; now: Date }): Promise<JobTitle | null> {
    // The unique index is on (department, lower(name)): a conflict is "name taken".
    const [row] = await this.exec
      .insert(jobTitles)
      .values({ ...input, createdAt: input.now, updatedAt: input.now })
      .onConflictDoNothing()
      .returning();
    return row ? toDomain(row) : null;
  }

  async insertMany(
    items: readonly { id: JobTitleId; departmentId: DepartmentId; name: string }[],
    now: Date,
  ): Promise<void> {
    if (items.length === 0) return;
    await this.exec
      .insert(jobTitles)
      .values(items.map((i) => ({ ...i, createdAt: now, updatedAt: now })))
      .onConflictDoNothing();
  }

  async update(id: JobTitleId, patch: { name: string; version: number; now: Date }): Promise<JobTitleUpdate> {
    let row: Row | undefined;
    try {
      [row] = await this.exec
        .update(jobTitles)
        .set({ name: patch.name, version: sql`${jobTitles.version} + 1`, updatedAt: patch.now })
        .where(and(eq(jobTitles.id, id), eq(jobTitles.version, patch.version)))
        .returning();
    } catch (e) {
      // The caller rolls the whole transaction back on this answer.
      if (pgErrorCode(e) === UNIQUE_VIOLATION) return { kind: 'name_taken' };
      throw e;
    }
    if (row) return { kind: 'updated', jobTitle: toDomain(row) };
    const current = await this.findAnyDepartment(id);
    return current ? { kind: 'stale', currentVersion: current.version } : { kind: 'missing' };
  }

  async delete(id: JobTitleId, version: number): Promise<JobTitleDelete> {
    let deleted: { id: string }[];
    try {
      deleted = await this.exec
        .delete(jobTitles)
        .where(and(eq(jobTitles.id, id), eq(jobTitles.version, version)))
        .returning({ id: jobTitles.id });
    } catch (e) {
      // users.job_title_id and metric_job_titles.job_title_id are `restrict`.
      if (pgErrorCode(e) === FOREIGN_KEY_VIOLATION) return { kind: 'in_use' };
      throw e;
    }
    if (deleted.length > 0) return { kind: 'deleted' };
    const current = await this.findAnyDepartment(id);
    return current ? { kind: 'stale', currentVersion: current.version } : { kind: 'missing' };
  }
}
