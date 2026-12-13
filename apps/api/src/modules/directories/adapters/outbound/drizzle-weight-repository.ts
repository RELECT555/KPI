import { and, asc, eq, sql } from 'drizzle-orm';
import { departmentFilter } from '../../../../platform/db/access-scope.js';
import { FOREIGN_KEY_VIOLATION, pgErrorCode, UNIQUE_VIOLATION } from '../../../../platform/db/errors.js';
import { db, type Database } from '../../../../platform/db/index.js';
import type { Tx } from '../../../../platform/unit-of-work/index.js';
import { brand, type DepartmentId, type WeightId } from '../../../../shared/ids/index.js';
import type { WeightDelete, WeightRepository, WeightUpdate } from '../../application/ports.js';
import type { Weight } from '../../domain/weight.js';
import type { ReadWeights, WeightDto } from '../../ports/index.js';
import { weights } from './tables.js';

type Row = typeof weights.$inferSelect;

// numeric comes back from the driver as a string: `Number()` at the edge only.
const toDomain = (r: Row): Weight => ({
  id: brand<WeightId>(r.id),
  departmentId: brand<DepartmentId>(r.departmentId),
  name: r.name,
  percent: Number(r.percent),
  version: r.version,
});

export class DrizzleWeightRepository implements WeightRepository, ReadWeights {
  constructor(private readonly exec: Database | Tx = db) {}

  withTx(tx: Tx): WeightRepository {
    return new DrizzleWeightRepository(tx);
  }

  async listInDepartment(departmentId: DepartmentId): Promise<Weight[]> {
    const rows = await this.exec
      .select()
      .from(weights)
      .where(departmentFilter(weights.departmentId, { departmentId }))
      .orderBy(asc(weights.percent), asc(sql`lower(${weights.name})`), asc(weights.id));
    return rows.map(toDomain);
  }

  async listForDepartment(departmentId: DepartmentId): Promise<WeightDto[]> {
    return (await this.listInDepartment(departmentId)).map(({ id, departmentId: d, name, percent }) => ({ id, departmentId: d, name, percent }));
  }

  async findInDepartment(departmentId: DepartmentId, id: WeightId): Promise<Weight | null> {
    const [row] = await this.exec
      .select()
      .from(weights)
      .where(and(eq(weights.id, id), departmentFilter(weights.departmentId, { departmentId })))
      .limit(1);
    return row ? toDomain(row) : null;
  }

  async findAnyDepartment(id: WeightId): Promise<Weight | null> {
    const [row] = await this.exec.select().from(weights).where(eq(weights.id, id)).limit(1);
    return row ? toDomain(row) : null;
  }

  async insert(input: { id: WeightId; departmentId: DepartmentId; name: string; percent: number; now: Date }): Promise<Weight | null> {
    // The unique index is on (department, lower(name)): a conflict is "name taken".
    const [row] = await this.exec
      .insert(weights)
      .values({
        id: input.id,
        departmentId: input.departmentId,
        name: input.name,
        percent: String(input.percent),
        createdAt: input.now,
        updatedAt: input.now,
      })
      .onConflictDoNothing()
      .returning();
    return row ? toDomain(row) : null;
  }

  async insertMany(
    items: readonly { id: WeightId; departmentId: DepartmentId; name: string; percent: number }[],
    now: Date,
  ): Promise<void> {
    if (items.length === 0) return;
    await this.exec
      .insert(weights)
      .values(items.map((i) => ({ ...i, percent: String(i.percent), createdAt: now, updatedAt: now })))
      .onConflictDoNothing();
  }

  async update(id: WeightId, patch: { name: string; percent: number; version: number; now: Date }): Promise<WeightUpdate> {
    let row: Row | undefined;
    try {
      [row] = await this.exec
        .update(weights)
        .set({ name: patch.name, percent: String(patch.percent), version: sql`${weights.version} + 1`, updatedAt: patch.now })
        .where(and(eq(weights.id, id), eq(weights.version, patch.version)))
        .returning();
    } catch (e) {
      // The caller rolls the whole transaction back on this answer.
      if (pgErrorCode(e) === UNIQUE_VIOLATION) return { kind: 'name_taken' };
      throw e;
    }
    if (row) return { kind: 'updated', weight: toDomain(row) };
    const current = await this.findAnyDepartment(id);
    return current ? { kind: 'stale', currentVersion: current.version } : { kind: 'missing' };
  }

  async delete(id: WeightId, version: number): Promise<WeightDelete> {
    let deleted: { id: string }[];
    try {
      deleted = await this.exec
        .delete(weights)
        .where(and(eq(weights.id, id), eq(weights.version, version)))
        .returning({ id: weights.id });
    } catch (e) {
      // review_items.weight_id is `restrict`.
      if (pgErrorCode(e) === FOREIGN_KEY_VIOLATION) return { kind: 'in_use' };
      throw e;
    }
    if (deleted.length > 0) return { kind: 'deleted' };
    const current = await this.findAnyDepartment(id);
    return current ? { kind: 'stale', currentVersion: current.version } : { kind: 'missing' };
  }
}
