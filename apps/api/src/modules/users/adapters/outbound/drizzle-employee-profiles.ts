import { and, inArray } from 'drizzle-orm';
import { departmentFilter } from '../../../../platform/db/access-scope.js';
import { db, type Database } from '../../../../platform/db/index.js';
import type { Tx } from '../../../../platform/unit-of-work/index.js';
import { brand, type DepartmentId, type UserId } from '../../../../shared/ids/index.js';
import type { EmployeeProfileDto, ReadEmployeeProfiles } from '../../ports/index.js';
import { users } from './tables.js';

export class DrizzleEmployeeProfiles implements ReadEmployeeProfiles {
  constructor(private readonly exec: Database | Tx = db) {}

  async findMany(departmentId: DepartmentId, ids: readonly UserId[]): Promise<EmployeeProfileDto[]> {
    if (ids.length === 0) return [];
    // The department is part of the query (INV-1): an id of another department is simply not returned.
    const rows = await this.exec
      .select({ id: users.id, displayName: users.displayName, version: users.version })
      .from(users)
      .where(and(departmentFilter(users.departmentId, { departmentId }), inArray(users.id, [...ids])));
    return rows.map((r) => ({ id: brand<UserId>(r.id), displayName: r.displayName, version: r.version }));
  }
}
