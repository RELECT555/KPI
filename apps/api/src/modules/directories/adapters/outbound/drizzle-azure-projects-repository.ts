import { and, asc, eq, inArray, notInArray, sql } from 'drizzle-orm';
import { db, type Database } from '../../../../platform/db/index.js';
import type { Tx } from '../../../../platform/unit-of-work/index.js';
import type { AzureProjectsRepository, CachedAzureProject } from '../../application/ports.js';
import type { AzureProjectDto, AzureProjectRecord } from '../../domain/azure-project.js';
import { azureProjects, projects } from './tables.js';

const UPSERT_CHUNK = 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class DrizzleAzureProjectsRepository implements AzureProjectsRepository {
  constructor(private readonly exec: Database | Tx = db) {}

  withTx(tx: Tx): AzureProjectsRepository {
    return new DrizzleAzureProjectsRepository(tx);
  }

  async upsertAll(records: AzureProjectRecord[], at: Date): Promise<void> {
    for (let i = 0; i < records.length; i += UPSERT_CHUNK) {
      await this.exec
        .insert(azureProjects)
        .values(
          records.slice(i, i + UPSERT_CHUNK).map((p) => ({
            externalId: p.externalId,
            name: p.name,
            url: p.url,
            isActive: true,
            syncedAt: at,
            createdAt: at,
            updatedAt: at,
          })),
        )
        .onConflictDoUpdate({
          target: azureProjects.externalId,
          set: { name: sql`excluded.name`, url: sql`excluded.url`, isActive: true, syncedAt: at, updatedAt: at },
        });
    }
  }

  async deactivateMissing(externalIds: string[], at: Date): Promise<void> {
    await this.exec
      .update(azureProjects)
      .set({ isActive: false, updatedAt: at })
      .where(and(eq(azureProjects.isActive, true), notInArray(azureProjects.externalId, externalIds)));
  }

  async listActive(departmentId: string | null): Promise<AzureProjectDto[]> {
    const attached =
      departmentId === null
        ? sql<boolean>`false`
        : sql<boolean>`exists (
            select 1 from ${projects}
            where ${projects.externalId} = ${azureProjects.externalId} and ${projects.departmentId} = ${departmentId}
          )`;
    const rows = await this.exec
      .select({
        id: azureProjects.id,
        externalId: azureProjects.externalId,
        name: azureProjects.name,
        url: azureProjects.url,
        attached,
      })
      .from(azureProjects)
      .where(eq(azureProjects.isActive, true))
      .orderBy(asc(sql`lower(${azureProjects.name})`), asc(azureProjects.id));
    return rows;
  }

  async findActive(ids: readonly string[]): Promise<CachedAzureProject[]> {
    // Not a uuid: it cannot exist, and the database would answer with an error instead of "no".
    const valid = ids.filter((id) => UUID.test(id));
    if (valid.length === 0) return [];
    return this.exec
      .select({ id: azureProjects.id, externalId: azureProjects.externalId, name: azureProjects.name })
      .from(azureProjects)
      .where(and(inArray(azureProjects.id, valid), eq(azureProjects.isActive, true)))
      .orderBy(asc(sql`lower(${azureProjects.name})`), asc(azureProjects.id));
  }
}
