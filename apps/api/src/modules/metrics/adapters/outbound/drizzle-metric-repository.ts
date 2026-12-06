import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { departmentFilter } from '../../../../platform/db/access-scope.js';
import { db, type Database } from '../../../../platform/db/index.js';
import type { Tx } from '../../../../platform/unit-of-work/index.js';
import { brand, type CriterionId, type DepartmentId, type JobTitleId, type MetricId } from '../../../../shared/ids/index.js';
import type { MetricRepository, MetricWrite } from '../../application/ports.js';
import type { Criterion } from '../../domain/criterion.js';
import type { Metric } from '../../domain/metric.js';
import { toCriterion } from './criterion-rows.js';
import { criteria, metricJobTitles, metrics } from './tables.js';

type Row = typeof metrics.$inferSelect;

export class DrizzleMetricRepository implements MetricRepository {
  constructor(private readonly exec: Database | Tx = db) {}

  withTx(tx: Tx): MetricRepository {
    return new DrizzleMetricRepository(tx);
  }

  async listInDepartment(departmentId: DepartmentId): Promise<Metric[]> {
    const rows = await this.exec
      .select()
      .from(metrics)
      .where(and(departmentFilter(metrics.departmentId, { departmentId }), isNull(metrics.archivedAt)))
      .orderBy(asc(metrics.createdAt), asc(metrics.id));
    return this.assemble(departmentId, rows);
  }

  async findInDepartment(departmentId: DepartmentId, id: MetricId): Promise<Metric | null> {
    const rows = await this.exec
      .select()
      .from(metrics)
      .where(and(eq(metrics.id, id), departmentFilter(metrics.departmentId, { departmentId }), isNull(metrics.archivedAt)))
      .limit(1);
    return (await this.assemble(departmentId, rows))[0] ?? null;
  }

  async lockInDepartment(departmentId: DepartmentId, id: MetricId): Promise<Metric | null> {
    const rows = await this.exec
      .select()
      .from(metrics)
      .where(and(eq(metrics.id, id), departmentFilter(metrics.departmentId, { departmentId }), isNull(metrics.archivedAt)))
      .limit(1)
      .for('update');
    return (await this.assemble(departmentId, rows))[0] ?? null;
  }

  async criterionIdsOfMetric(departmentId: DepartmentId, metricId: MetricId): Promise<CriterionId[]> {
    // `criteria` has no `department_id`: filtered through the parent metric, in the same query (INV-1).
    const rows = await this.exec
      .select({ id: criteria.id })
      .from(criteria)
      .innerJoin(metrics, eq(metrics.id, criteria.metricId))
      .where(and(eq(metrics.id, metricId), departmentFilter(metrics.departmentId, { departmentId })))
      .orderBy(asc(criteria.id));
    return rows.map((r) => brand<CriterionId>(r.id));
  }

  async insert(input: {
    id: MetricId;
    departmentId: DepartmentId;
    title: string;
    description: string;
    jobTitleIds: readonly JobTitleId[];
    now: Date;
  }): Promise<Metric> {
    await this.exec.insert(metrics).values({
      id: input.id,
      departmentId: input.departmentId,
      title: input.title,
      description: input.description,
      createdAt: input.now,
      updatedAt: input.now,
    });
    await this.setJobTitles(input.id, input.jobTitleIds);
    const created = await this.findInDepartment(input.departmentId, input.id);
    if (!created) throw new Error('metric insert is not visible in its own transaction');
    return created;
  }

  async update(
    id: MetricId,
    patch: { title?: string; description?: string; jobTitleIds?: readonly JobTitleId[] },
    version: number,
    now: Date,
  ): Promise<MetricWrite> {
    const [row] = await this.exec
      .update(metrics)
      .set({
        ...(patch.title === undefined ? {} : { title: patch.title }),
        ...(patch.description === undefined ? {} : { description: patch.description }),
        version: sql`${metrics.version} + 1`,
        updatedAt: now,
      })
      .where(and(eq(metrics.id, id), eq(metrics.version, version), isNull(metrics.archivedAt)))
      .returning();
    if (!row) return this.whyNot(id);
    if (patch.jobTitleIds) await this.setJobTitles(id, patch.jobTitleIds);
    const [assembled] = await this.assemble(brand<DepartmentId>(row.departmentId), [row]);
    if (!assembled) throw new Error('metric update is not visible in its own transaction');
    return { kind: 'written', metric: assembled };
  }

  async archive(
    id: MetricId,
    version: number,
    now: Date,
  ): Promise<{ kind: 'archived' } | { kind: 'stale'; currentVersion: number } | { kind: 'missing' }> {
    const archived = await this.exec
      .update(metrics)
      .set({ archivedAt: now, version: sql`${metrics.version} + 1`, updatedAt: now })
      .where(and(eq(metrics.id, id), eq(metrics.version, version), isNull(metrics.archivedAt)))
      .returning({ id: metrics.id });
    if (archived.length === 0) {
      const why = await this.whyNot(id);
      return why.kind === 'stale' ? why : { kind: 'missing' };
    }
    // An archived metric must not pin a job title: the assignment goes, the audit row keeps it.
    await this.exec.delete(metricJobTitles).where(eq(metricJobTitles.metricId, id));
    return { kind: 'archived' };
  }

  private async setJobTitles(metricId: MetricId, jobTitleIds: readonly JobTitleId[]): Promise<void> {
    await this.exec.delete(metricJobTitles).where(eq(metricJobTitles.metricId, metricId));
    if (jobTitleIds.length > 0) {
      await this.exec.insert(metricJobTitles).values(jobTitleIds.map((jobTitleId) => ({ metricId, jobTitleId })));
    }
  }

  private async whyNot(id: MetricId): Promise<{ kind: 'stale'; currentVersion: number } | { kind: 'missing' }> {
    const [current] = await this.exec
      .select({ version: metrics.version })
      .from(metrics)
      .where(and(eq(metrics.id, id), isNull(metrics.archivedAt)))
      .limit(1);
    return current ? { kind: 'stale', currentVersion: current.version } : { kind: 'missing' };
  }

  /**
   * Attaches the assignment and the active criteria to metric rows already
   * filtered by department. Both children are read through their parent in the
   * same query (INV-1): `metric_job_titles` and `criteria` have no `department_id`.
   */
  private async assemble(departmentId: DepartmentId, rows: readonly Row[]): Promise<Metric[]> {
    if (rows.length === 0) return [];
    const ids = rows.map((r) => r.id);
    const titles = await this.exec
      .select({ metricId: metricJobTitles.metricId, jobTitleId: metricJobTitles.jobTitleId })
      .from(metricJobTitles)
      .innerJoin(metrics, eq(metrics.id, metricJobTitles.metricId))
      .where(and(inArray(metricJobTitles.metricId, ids), departmentFilter(metrics.departmentId, { departmentId })))
      .orderBy(asc(metricJobTitles.jobTitleId));
    const children = await this.exec
      .select({ criterion: criteria })
      .from(criteria)
      .innerJoin(metrics, eq(metrics.id, criteria.metricId))
      .where(and(inArray(criteria.metricId, ids), isNull(criteria.archivedAt), departmentFilter(metrics.departmentId, { departmentId })))
      .orderBy(asc(criteria.position), asc(criteria.id));

    const titlesOf = new Map<string, JobTitleId[]>();
    for (const t of titles) titlesOf.set(t.metricId, [...(titlesOf.get(t.metricId) ?? []), brand<JobTitleId>(t.jobTitleId)]);
    const criteriaOf = new Map<string, Criterion[]>();
    for (const { criterion } of children) {
      criteriaOf.set(criterion.metricId, [...(criteriaOf.get(criterion.metricId) ?? []), toCriterion(criterion)]);
    }
    return rows.map((r) => ({
      id: brand<MetricId>(r.id),
      departmentId: brand<DepartmentId>(r.departmentId),
      title: r.title,
      description: r.description,
      jobTitleIds: titlesOf.get(r.id) ?? [],
      criteria: criteriaOf.get(r.id) ?? [],
      version: r.version,
    }));
  }
}
