import { asc, eq, sql } from 'drizzle-orm';
import { db, type Database } from '../../../../platform/db/index.js';
import { pgErrorCode, UNIQUE_VIOLATION } from '../../../../platform/db/errors.js';
import type { Tx } from '../../../../platform/unit-of-work/index.js';
import { brand, type DepartmentId } from '../../../../shared/ids/index.js';
import type { DepartmentRepository, UpdateOutcome } from '../../application/ports.js';
import type { Department } from '../../domain/department.js';
import type { ReadDepartment } from '../../ports/index.js';
import { departments } from './tables.js';

type Row = typeof departments.$inferSelect;

const toDomain = (r: Row): Department => ({ id: brand<DepartmentId>(r.id), name: r.name, version: r.version });

export class DrizzleDepartmentRepository implements DepartmentRepository, ReadDepartment {
  constructor(private readonly exec: Database | Tx = db) {}

  withTx(tx: Tx): DepartmentRepository {
    return new DrizzleDepartmentRepository(tx);
  }

  async listAll(): Promise<Department[]> {
    const rows = await this.exec.select().from(departments).orderBy(asc(sql`lower(${departments.name})`), asc(departments.id));
    return rows.map(toDomain);
  }

  async find(id: DepartmentId): Promise<Department | null> {
    const [row] = await this.exec.select().from(departments).where(eq(departments.id, id)).limit(1);
    return row ? toDomain(row) : null;
  }

  async insert(input: { id: DepartmentId; name: string; now: Date }): Promise<Department | null> {
    // The unique index is on lower(name): a conflict on it is "name taken".
    const [row] = await this.exec
      .insert(departments)
      .values({ id: input.id, name: input.name, createdAt: input.now, updatedAt: input.now })
      .onConflictDoNothing()
      .returning();
    return row ? toDomain(row) : null;
  }

  async update(id: DepartmentId, patch: { name: string; version: number; now: Date }): Promise<UpdateOutcome> {
    let row: Row | undefined;
    try {
      [row] = await this.exec
        .update(departments)
        .set({ name: patch.name, version: sql`${departments.version} + 1`, updatedAt: patch.now })
        .where(sql`${departments.id} = ${id} and ${departments.version} = ${patch.version}`)
        .returning();
    } catch (e) {
      // The caller rolls the whole transaction back on this answer.
      if (pgErrorCode(e) === UNIQUE_VIOLATION) return { kind: 'name_taken' };
      throw e;
    }
    if (row) return { kind: 'updated', department: toDomain(row) };
    const current = await this.find(id);
    return current ? { kind: 'stale', currentVersion: current.version } : { kind: 'missing' };
  }
}
