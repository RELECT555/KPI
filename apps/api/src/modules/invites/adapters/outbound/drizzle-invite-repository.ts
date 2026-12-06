import { and, desc, eq, gt, isNull } from 'drizzle-orm';
import { departmentFilter } from '../../../../platform/db/access-scope.js';
import { db, type Database } from '../../../../platform/db/index.js';
import type { Tx } from '../../../../platform/unit-of-work/index.js';
import { brand, type DepartmentId, type UserId } from '../../../../shared/ids/index.js';
import type { InviteRepository, NewInvite } from '../../application/ports.js';
import type { Invite } from '../../domain/invite.js';
import { invites } from './tables.js';

type Row = typeof invites.$inferSelect;

const toDomain = (r: Row): Invite => ({
  id: r.id,
  userId: brand<UserId>(r.userId),
  departmentId: r.departmentId === null ? null : brand<DepartmentId>(r.departmentId),
  tokenSealed: r.tokenSealed,
  grantsAdmin: r.grantsAdmin,
  createdBy: r.createdBy === null ? null : brand<UserId>(r.createdBy),
  createdAt: r.createdAt,
  expiresAt: r.expiresAt,
  usedAt: r.usedAt,
  revokedAt: r.revokedAt,
});

const first = (rows: Row[]): Invite | null => (rows[0] ? toDomain(rows[0]) : null);

export class DrizzleInviteRepository implements InviteRepository {
  constructor(private readonly exec: Database | Tx = db) {}

  withTx(tx: Tx): InviteRepository {
    return new DrizzleInviteRepository(tx);
  }

  async insert(invite: NewInvite): Promise<Invite> {
    const created = first(await this.exec.insert(invites).values(invite).returning());
    if (!created) throw new Error('insert: no invite row returned');
    return created;
  }

  async findByTokenHash(tokenHash: string): Promise<Invite | null> {
    return first(await this.exec.select().from(invites).where(eq(invites.tokenHash, tokenHash)).limit(1));
  }

  async lockByTokenHash(tokenHash: string): Promise<Invite | null> {
    return first(await this.exec.select().from(invites).where(eq(invites.tokenHash, tokenHash)).for('update'));
  }

  async lockById(id: string): Promise<Invite | null> {
    return first(await this.exec.select().from(invites).where(eq(invites.id, id)).for('update'));
  }

  async listPending(q: { now: Date; limit: number; departmentId: DepartmentId | null }): Promise<Invite[]> {
    const rows = await this.exec
      .select()
      .from(invites)
      .where(
        and(
          isNull(invites.usedAt),
          isNull(invites.revokedAt),
          gt(invites.expiresAt, q.now),
          departmentFilter(invites.departmentId, { departmentId: q.departmentId }),
        ),
      )
      .orderBy(desc(invites.createdAt), desc(invites.id))
      .limit(q.limit);
    return rows.map(toDomain);
  }

  async revokePendingOfUser(userId: UserId, at: Date): Promise<void> {
    await this.exec
      .update(invites)
      .set({ revokedAt: at, tokenSealed: null })
      .where(and(eq(invites.userId, userId), isNull(invites.usedAt), isNull(invites.revokedAt)));
  }

  async markUsed(id: string, at: Date): Promise<void> {
    await this.exec.update(invites).set({ usedAt: at, tokenSealed: null }).where(eq(invites.id, id));
  }

  async markRevoked(id: string, at: Date): Promise<void> {
    await this.exec.update(invites).set({ revokedAt: at, tokenSealed: null }).where(eq(invites.id, id));
  }
}
