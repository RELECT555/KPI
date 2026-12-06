import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { departmentFilter } from '../../../../platform/db/access-scope.js';
import { FOREIGN_KEY_VIOLATION, pgErrorCode } from '../../../../platform/db/errors.js';
import { db, type Database } from '../../../../platform/db/index.js';
import type { Tx } from '../../../../platform/unit-of-work/index.js';
import { brand, type DepartmentId, type ProjectId } from '../../../../shared/ids/index.js';
import type { NewProject, ProjectDelete, ProjectRepository } from '../../application/ports.js';
import type { Project } from '../../domain/project.js';
import type { ReadProjects } from '../../ports/index.js';
import { projects } from './tables.js';

type Row = typeof projects.$inferSelect;

const toDomain = (r: Row): Project => ({
  id: brand<ProjectId>(r.id),
  departmentId: brand<DepartmentId>(r.departmentId),
  name: r.name,
  color: r.color,
  externalId: r.externalId,
});

const byName = [asc(sql`lower(${projects.name})`), asc(projects.id)] as const;

export class DrizzleProjectRepository implements ProjectRepository, ReadProjects {
  constructor(private readonly exec: Database | Tx = db) {}

  withTx(tx: Tx): ProjectRepository {
    return new DrizzleProjectRepository(tx);
  }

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
      .orderBy(...byName);
    return rows.map(toDomain);
  }

  async findInDepartment(departmentId: DepartmentId, id: ProjectId): Promise<Project | null> {
    const [row] = await this.exec
      .select()
      .from(projects)
      .where(and(eq(projects.id, id), departmentFilter(projects.departmentId, { departmentId })))
      .limit(1);
    return row ? toDomain(row) : null;
  }

  async findAnyDepartment(id: ProjectId): Promise<Project | null> {
    const [row] = await this.exec.select().from(projects).where(eq(projects.id, id)).limit(1);
    return row ? toDomain(row) : null;
  }

  async listByExternalIds(departmentId: DepartmentId, externalIds: readonly string[]): Promise<Project[]> {
    if (externalIds.length === 0) return [];
    const rows = await this.exec
      .select()
      .from(projects)
      .where(and(inArray(projects.externalId, [...externalIds]), departmentFilter(projects.departmentId, { departmentId })))
      .orderBy(...byName);
    return rows.map(toDomain);
  }

  async insertMissing(items: readonly NewProject[]): Promise<Project[]> {
    if (items.length === 0) return [];
    const rows = await this.exec
      .insert(projects)
      .values(
        items.map((i) => ({
          id: i.id,
          departmentId: i.departmentId,
          name: i.name,
          color: i.color,
          externalId: i.externalId,
          createdAt: i.now,
          updatedAt: i.now,
        })),
      )
      // The partial unique index `(department_id, external_id)`: an attached project is left as it is.
      .onConflictDoNothing({ target: [projects.departmentId, projects.externalId], where: sql`${projects.externalId} is not null` })
      .returning();
    return rows.map(toDomain);
  }

  async delete(id: ProjectId): Promise<ProjectDelete> {
    try {
      const deleted = await this.exec.delete(projects).where(eq(projects.id, id)).returning({ id: projects.id });
      return deleted.length > 0 ? { kind: 'deleted' } : { kind: 'missing' };
    } catch (e) {
      // criteria.project_id is `restrict`.
      if (pgErrorCode(e) === FOREIGN_KEY_VIOLATION) return { kind: 'in_use' };
      throw e;
    }
  }
}
