import { and, eq, isNull, sql } from 'drizzle-orm';
import { departmentFilter } from '../../../../platform/db/access-scope.js';
import { db, type Database } from '../../../../platform/db/index.js';
import type { Tx } from '../../../../platform/unit-of-work/index.js';
import type { CriterionId, DepartmentId, MetricId } from '../../../../shared/ids/index.js';
import type { CriterionRepository, CriterionWrite } from '../../application/ports.js';
import type { Criterion, CriterionFields } from '../../domain/criterion.js';
import { toColumns, toCriterion } from './criterion-rows.js';
import { criteria, metrics } from './tables.js';

export class DrizzleCriterionRepository implements CriterionRepository {
  constructor(private readonly exec: Database | Tx = db) {}

  withTx(tx: Tx): CriterionRepository {
    return new DrizzleCriterionRepository(tx);
  }

  async findInDepartment(departmentId: DepartmentId, id: CriterionId): Promise<Criterion | null> {
    // `criteria` has no `department_id`: the parent metric carries it, in the same query (INV-1).
    const [row] = await this.exec
      .select({ criterion: criteria })
      .from(criteria)
      .innerJoin(metrics, eq(metrics.id, criteria.metricId))
      .where(
        and(eq(criteria.id, id), isNull(criteria.archivedAt), isNull(metrics.archivedAt), departmentFilter(metrics.departmentId, { departmentId })),
      )
      .limit(1);
    return row ? toCriterion(row.criterion) : null;
  }

  async insert(input: { id: CriterionId; metricId: MetricId; fields: CriterionFields; now: Date }): Promise<Criterion> {
    // The metric row is locked by the caller, so max + 1 cannot race. Archived rows keep their numbers.
    const [last] = await this.exec
      .select({ max: sql<number>`coalesce(max(${criteria.position}), 0)` })
      .from(criteria)
      .where(eq(criteria.metricId, input.metricId));
    const [row] = await this.exec
      .insert(criteria)
      .values({
        id: input.id,
        metricId: input.metricId,
        position: Number(last?.max ?? 0) + 1,
        ...toColumns(input.fields),
        createdAt: input.now,
        updatedAt: input.now,
      })
      .returning();
    if (!row) throw new Error('criterion insert returned no row');
    return toCriterion(row);
  }

  async update(id: CriterionId, fields: CriterionFields, version: number, now: Date): Promise<CriterionWrite> {
    const [row] = await this.exec
      .update(criteria)
      .set({ ...toColumns(fields), version: sql`${criteria.version} + 1`, updatedAt: now })
      .where(and(eq(criteria.id, id), eq(criteria.version, version), isNull(criteria.archivedAt)))
      .returning();
    if (row) return { kind: 'written', criterion: toCriterion(row) };
    return this.whyNot(id);
  }

  async archive(
    id: CriterionId,
    version: number,
    now: Date,
  ): Promise<{ kind: 'archived' } | { kind: 'stale'; currentVersion: number } | { kind: 'missing' }> {
    const archived = await this.exec
      .update(criteria)
      // The project binding goes too: an archived criterion must not keep a project attached.
      .set({ archivedAt: now, projectId: null, version: sql`${criteria.version} + 1`, updatedAt: now })
      .where(and(eq(criteria.id, id), eq(criteria.version, version), isNull(criteria.archivedAt)))
      .returning({ id: criteria.id });
    if (archived.length > 0) return { kind: 'archived' };
    const why = await this.whyNot(id);
    return why.kind === 'stale' ? why : { kind: 'missing' };
  }

  async setPositions(metricId: MetricId, orderedIds: readonly CriterionId[], now: Date): Promise<void> {
    for (const [index, id] of orderedIds.entries()) {
      await this.exec
        .update(criteria)
        .set({ position: index + 1, updatedAt: now })
        .where(and(eq(criteria.id, id), eq(criteria.metricId, metricId)));
    }
  }

  private async whyNot(id: CriterionId): Promise<{ kind: 'stale'; currentVersion: number } | { kind: 'missing' }> {
    const [current] = await this.exec
      .select({ version: criteria.version })
      .from(criteria)
      .where(and(eq(criteria.id, id), isNull(criteria.archivedAt)))
      .limit(1);
    return current ? { kind: 'stale', currentVersion: current.version } : { kind: 'missing' };
  }
}
