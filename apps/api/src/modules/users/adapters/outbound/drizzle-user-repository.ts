import { and, eq, isNotNull, sql } from 'drizzle-orm';
import { db, type Database } from '../../../../platform/db/index.js';
import type { Tx } from '../../../../platform/unit-of-work/index.js';
import { brand, type DepartmentId, type JobTitleId, type UserId } from '../../../../shared/ids/index.js';
import type { UserRepository } from '../../application/ports.js';
import type { User } from '../../domain/user.js';
import { users } from './tables.js';

type Row = typeof users.$inferSelect;

export function toDomain(r: Row): User {
  return {
    id: brand<UserId>(r.id),
    email: r.email,
    displayName: r.displayName,
    role: r.role,
    isAdmin: r.isAdmin,
    departmentId: r.departmentId === null ? null : brand<DepartmentId>(r.departmentId),
    jobTitleId: r.jobTitleId === null ? null : brand<JobTitleId>(r.jobTitleId),
    authProvider: r.authProvider,
    hasPassword: r.passwordHash !== null,
    sessionEpoch: r.sessionEpoch,
    deactivatedAt: r.deactivatedAt,
    version: r.version,
  };
}

export class DrizzleUserRepository implements UserRepository {
  constructor(private readonly exec: Database | Tx = db) {}

  withTx(tx: Tx): DrizzleUserRepository {
    return new DrizzleUserRepository(tx);
  }

  async findById(id: UserId): Promise<User | null> {
    const [row] = await this.exec.select().from(users).where(eq(users.id, id)).limit(1);
    return row ? toDomain(row) : null;
  }

  async findLocalCredentials(email: string): Promise<{ id: UserId; passwordHash: string } | null> {
    const [row] = await this.exec
      .select({ id: users.id, passwordHash: users.passwordHash })
      .from(users)
      .where(and(eq(sql`lower(${users.email})`, email), eq(users.authProvider, 'local'), isNotNull(users.passwordHash)))
      .limit(1);
    return row?.passwordHash ? { id: brand<UserId>(row.id), passwordHash: row.passwordHash } : null;
  }

  async bumpSessionEpoch(id: UserId): Promise<void> {
    await this.exec
      .update(users)
      .set({ sessionEpoch: sql`${users.sessionEpoch} + 1`, updatedAt: sql`now()` })
      .where(eq(users.id, id));
  }
}
