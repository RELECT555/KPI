import { and, asc, eq, isNull, lt, notInArray, or, sql, type SQL } from 'drizzle-orm';
import { db, type Database } from '../../../../platform/db/index.js';
import type { Tx } from '../../../../platform/unit-of-work/index.js';
import { ValidationError } from '../../../../shared/errors/index.js';
import type { AzurePeopleRepository } from '../../application/ports.js';
import { avatarDataUrl, type AvatarImage, type AzurePersonDto, type AzurePersonListItem, type AzurePersonRecord } from '../../domain/azure-person.js';
import { azurePeople, users } from './tables.js';

const UPSERT_CHUNK = 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Hidden from the picker AND from `findAddable`, in the same SQL (INV-1): a person
// already linked to an account, or whose e-mail is any user's, in any department.
// The two are indistinguishable from a person who does not exist.
const addable: SQL = and(
  eq(azurePeople.isActive, true),
  sql`not exists (
    select 1 from ${users}
    where ${users.azurePersonId} = ${azurePeople.id} or lower(${users.email}) = lower(${azurePeople.email})
  )`,
) as SQL;

const sortKey = sql<string>`lower(${azurePeople.name})`;

const invalidCursor = () => new ValidationError('Invalid cursor', { field: 'cursor', rule: 'malformed' }, 'validation.invalid');

function encodeCursor(key: string, id: string): string {
  return Buffer.from(JSON.stringify([key, id]), 'utf8').toString('base64url');
}

function decodeCursor(cursor: string): { key: string; id: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
  } catch {
    throw invalidCursor();
  }
  if (!Array.isArray(parsed) || typeof parsed[0] !== 'string' || typeof parsed[1] !== 'string' || !UUID.test(parsed[1])) throw invalidCursor();
  return { key: parsed[0], id: parsed[1] };
}

/** The user's words as a literal `ilike` pattern: `%`, `_` and `\` mean themselves. */
const likePattern = (search: string) => `%${search.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

export class DrizzleAzurePeopleRepository implements AzurePeopleRepository {
  constructor(private readonly exec: Database | Tx = db) {}

  withTx(tx: Tx): AzurePeopleRepository {
    return new DrizzleAzurePeopleRepository(tx);
  }

  async upsertAll(people: AzurePersonRecord[], at: Date): Promise<void> {
    for (let i = 0; i < people.length; i += UPSERT_CHUNK) {
      await this.exec
        .insert(azurePeople)
        .values(
          people.slice(i, i + UPSERT_CHUNK).map((p) => ({
            externalId: p.descriptor,
            name: p.name,
            email: p.email,
            isActive: true,
            syncedAt: at,
            createdAt: at,
            updatedAt: at,
          })),
        )
        .onConflictDoUpdate({
          target: azurePeople.externalId,
          set: { name: sql`excluded.name`, email: sql`excluded.email`, isActive: true, syncedAt: at, updatedAt: at },
        });
    }
  }

  async deactivateMissing(descriptors: string[], at: Date): Promise<void> {
    await this.exec
      .update(azurePeople)
      .set({ isActive: false, updatedAt: at })
      .where(and(eq(azurePeople.isActive, true), notInArray(azurePeople.externalId, descriptors)));
  }

  async listAddable(q: { search: string | null; limit: number; cursor: string | null }) {
    const after = q.cursor === null ? null : decodeCursor(q.cursor);
    const pattern = q.search === null ? null : likePattern(q.search);
    const rows = await this.exec
      .select({ id: azurePeople.id, name: azurePeople.name, email: azurePeople.email, key: sortKey, avatar: azurePeople.avatar, avatarType: azurePeople.avatarType })
      .from(azurePeople)
      .where(
        and(
          addable,
          pattern === null ? undefined : sql`(${azurePeople.name} ilike ${pattern} or ${azurePeople.email} ilike ${pattern})`,
          after === null ? undefined : sql`(${sortKey}, ${azurePeople.id}) > (${after.key}, ${after.id}::uuid)`,
        ),
      )
      .orderBy(asc(sortKey), asc(azurePeople.id))
      .limit(q.limit + 1);
    const page = rows.slice(0, q.limit);
    const last = page[page.length - 1];
    return {
      items: page.map(
        (r): AzurePersonListItem => ({
          id: r.id,
          name: r.name,
          email: r.email,
          avatar: r.avatar === null || r.avatarType === null ? null : avatarDataUrl({ type: r.avatarType as AvatarImage['type'], bytes: r.avatar }),
        }),
      ),
      nextCursor: rows.length > q.limit && last ? encodeCursor(last.key, last.id) : null,
    };
  }

  async listNeedingAvatar(staleBefore: Date): Promise<string[]> {
    const rows = await this.exec
      .select({ externalId: azurePeople.externalId })
      .from(azurePeople)
      .where(and(eq(azurePeople.isActive, true), or(isNull(azurePeople.avatarFetchedAt), lt(azurePeople.avatarFetchedAt, staleBefore))));
    return rows.map((r) => r.externalId);
  }

  async saveAvatar(descriptor: string, image: AvatarImage | null, at: Date): Promise<void> {
    await this.exec
      .update(azurePeople)
      .set({ avatar: image?.bytes ?? null, avatarType: image?.type ?? null, avatarFetchedAt: at })
      .where(eq(azurePeople.externalId, descriptor));
  }

  async findAddable(id: string): Promise<AzurePersonDto | null> {
    // Not a uuid: it cannot exist, and the database would answer with an error instead of "no".
    if (!UUID.test(id)) return null;
    const [row] = await this.exec
      .select({ id: azurePeople.id, name: azurePeople.name, email: azurePeople.email })
      .from(azurePeople)
      .where(and(eq(azurePeople.id, id), addable))
      .limit(1);
    return row ?? null;
  }
}
