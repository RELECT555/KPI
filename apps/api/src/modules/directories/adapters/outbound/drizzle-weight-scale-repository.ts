import { and, eq, sql } from 'drizzle-orm';
import type { MetricWeights } from '@kpi/scoring';
import { departmentFilter } from '../../../../platform/db/access-scope.js';
import { db, type Database } from '../../../../platform/db/index.js';
import type { Tx } from '../../../../platform/unit-of-work/index.js';
import { brand, type DepartmentId } from '../../../../shared/ids/index.js';
import type { WeightScaleRepository, WeightScaleUpdate } from '../../application/ports.js';
import type { WeightScale } from '../../domain/weight-scale.js';
import type { ReadWeightScale, WeightScaleDto } from '../../ports/index.js';
import { weightScales } from './tables.js';

type Row = typeof weightScales.$inferSelect;

// numeric comes back from the driver as a string: `Number()` at the edge only.
const toDomain = (r: Row): WeightScale => ({
  id: r.id,
  departmentId: brand<DepartmentId>(r.departmentId),
  s: Number(r.s),
  m: Number(r.m),
  l: Number(r.l),
  version: r.version,
});

export class DrizzleWeightScaleRepository implements WeightScaleRepository, ReadWeightScale {
  constructor(private readonly exec: Database | Tx = db) {}

  withTx(tx: Tx): WeightScaleRepository {
    return new DrizzleWeightScaleRepository(tx);
  }

  async findInDepartment(departmentId: DepartmentId): Promise<WeightScale | null> {
    const [row] = await this.exec
      .select()
      .from(weightScales)
      .where(departmentFilter(weightScales.departmentId, { departmentId }))
      .limit(1);
    return row ? toDomain(row) : null;
  }

  async find(departmentId: DepartmentId): Promise<WeightScaleDto | null> {
    const scale = await this.findInDepartment(departmentId);
    return scale && { s: scale.s, m: scale.m, l: scale.l };
  }

  async insert(input: { id: string; departmentId: DepartmentId; weights: MetricWeights; now: Date }): Promise<void> {
    await this.exec.insert(weightScales).values({
      id: input.id,
      departmentId: input.departmentId,
      s: String(input.weights.s),
      m: String(input.weights.m),
      l: String(input.weights.l),
      createdAt: input.now,
      updatedAt: input.now,
    });
  }

  async update(
    departmentId: DepartmentId,
    patch: { weights: MetricWeights; version: number; now: Date },
  ): Promise<WeightScaleUpdate> {
    const [row] = await this.exec
      .update(weightScales)
      .set({
        s: String(patch.weights.s),
        m: String(patch.weights.m),
        l: String(patch.weights.l),
        version: sql`${weightScales.version} + 1`,
        updatedAt: patch.now,
      })
      .where(and(eq(weightScales.departmentId, departmentId), eq(weightScales.version, patch.version)))
      .returning();
    if (row) return { kind: 'updated', scale: toDomain(row) };
    const current = await this.findInDepartment(departmentId);
    return current ? { kind: 'stale', currentVersion: current.version } : { kind: 'missing' };
  }
}
