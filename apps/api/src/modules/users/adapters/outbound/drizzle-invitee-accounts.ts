import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { db, type Database } from '../../../../platform/db/index.js';
import type { Tx } from '../../../../platform/unit-of-work/index.js';
import { brand, type DepartmentId, type UserId } from '../../../../shared/ids/index.js';
import type { InviteeAccounts, InviteeDto } from '../../ports/index.js';
import { users } from './tables.js';

type Row = typeof users.$inferSelect;

const toDto = (r: Row): InviteeDto => ({
  id: brand<UserId>(r.id),
  email: r.email,
  displayName: r.displayName,
  departmentId: r.departmentId === null ? null : brand<DepartmentId>(r.departmentId),
  isAdmin: r.isAdmin,
  active: r.deactivatedAt === null,
  hasPassword: r.passwordHash !== null,
  sessionEpoch: r.sessionEpoch,
});

export class DrizzleInviteeAccounts implements InviteeAccounts {
  constructor(private readonly exec: Database | Tx = db) {}

  async find(id: UserId): Promise<InviteeDto | null> {
    const [row] = await this.exec.select().from(users).where(eq(users.id, id)).limit(1);
    return row ? toDto(row) : null;
  }

  async findMany(ids: readonly UserId[]): Promise<InviteeDto[]> {
    if (ids.length === 0) return [];
    const rows = await this.exec.select().from(users).where(inArray(users.id, [...ids]));
    return rows.map(toDto);
  }

  async viewerOf(id: UserId) {
    const found = await this.find(id);
    return found ? { id: found.id, departmentId: found.departmentId, isAdmin: found.isAdmin } : null;
  }

  async setPasswordInTx(tx: Tx, id: UserId, passwordHash: string): Promise<boolean> {
    const rows = await tx
      .update(users)
      .set({ passwordHash, version: sql`${users.version} + 1`, updatedAt: sql`now()` })
      .where(and(eq(users.id, id), isNull(users.passwordHash)))
      .returning({ id: users.id });
    return rows.length === 1;
  }
}
