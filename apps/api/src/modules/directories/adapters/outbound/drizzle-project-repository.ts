import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { departmentFilter } from '../../../../platform/db/access-scope.js';
import { db, type Database } from '../../../../platform/db/index.js';
import type { Tx } from '../../../../platform/unit-of-work/index.js';
import { brand, type DepartmentId, type ProjectId } from '../../../../shared/ids/index.js';
import type { ProjectRepository } from '../../application/ports.js';
import type { Project } from '../../domain/project.js';
import type { ReadProjects } from '../../ports/index.js';
import { projects } from './tables.js';

export class DrizzleProjectRepository implements ProjectRepository, ReadProjects {
  constructor(private readonly exec: Database | Tx = db) {}

  async exists(departmentId: DepartmentId, id: ProjectId): Promise<boolean> {
    const rows = await this.exec
      .select({ id: projects.id })
      .from(projects)
      .where(and(eq(projects.id, id), departmentFilter(projects.departmentId, { departmentId })))
      .limit(1);
    return rows.length > 0;
  }

  async namesOf(departmentId: DepartmentId, ids: readonly ProjectId[]): Promise<{ id: ProjectId; name: string }[]> {
    if (ids.length === 0) return [];
    const rows = await this.exec
      .select({ id: projects.id, name: projects.name })
      .from(projects)
      .where(and(inArray(projects.id, [...ids]), departmentFilter(projects.departmentId, { departmentId })));
    return rows.map((r) => ({ id: brand<ProjectId>(r.id), name: r.name }));
  }

  async listInDepartment(departmentId: DepartmentId): Promise<Project[]> {
    const rows = await this.exec
      .select()
      .from(projects)
      .where(departmentFilter(projects.departmentId, { departmentId }))
      .orderBy(asc(sql`lower(${projects.name})`), asc(projects.id));
    return rows.map((r) => ({
      id: brand<ProjectId>(r.id),
      departmentId: brand<DepartmentId>(r.departmentId),
      name: r.name,
      color: r.color,
      externalId: r.externalId,
    }));
  }
}
