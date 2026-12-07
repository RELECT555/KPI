import { and, asc, eq, sql } from 'drizzle-orm';
import { departmentFilter } from '../../../../platform/db/access-scope.js';
import { db, type Database } from '../../../../platform/db/index.js';
import { FOREIGN_KEY_VIOLATION, pgConstraint, pgErrorCode, UNIQUE_VIOLATION } from '../../../../platform/db/errors.js';
import type { Tx } from '../../../../platform/unit-of-work/index.js';
import { brand, type DepartmentId, type JobTitleId, type UserId } from '../../../../shared/ids/index.js';
import type {
  AccountInsert,
  AccountRepository,
  AccountUpdate,
  AccountWrite,
  NewAccount,
  NewPendingAccount,
  PendingInsert,
  RosterEntry,
} from '../../application/ports.js';
import { storedAvatarUrl } from '../../domain/azure-person.js';
import type { Role, User } from '../../domain/user.js';
import { toDomain } from './drizzle-user-repository.js';
import { azurePeople, users } from './tables.js';

const MANAGER_UNIQUE = 'users_one_manager_per_department_uq';
const EMAIL_UNIQUE = 'users_email_lower_uq';
const AZURE_PERSON_UNIQUE = 'users_azure_person_uq';

/** The unique index that refused a write, as the outcome the use-case speaks. */
function refusal(e: unknown): 'manager_exists' | 'email_taken' | null {
  if (pgErrorCode(e) !== UNIQUE_VIOLATION) return null;
  const constraint = pgConstraint(e);
  if (constraint === MANAGER_UNIQUE) return 'manager_exists';
  // A person linked meanwhile is as unavailable as an e-mail that is taken.
  if (constraint === EMAIL_UNIQUE || constraint === AZURE_PERSON_UNIQUE) return 'email_taken';
  return null;
}

export class DrizzleAccountRepository implements AccountRepository {
  constructor(private readonly exec: Database | Tx = db) {}

  withTx(tx: Tx): AccountRepository {
    return new DrizzleAccountRepository(tx);
  }

  async listInDepartment(departmentId: DepartmentId, filter: { role?: Role }): Promise<RosterEntry[]> {
    // The picture lives with the directory person the account is linked to; the join sits in the same
    // statement as the department filter, so it adds nothing a viewer could not already see (INV-1).
    const rows = await this.exec
      .select({ user: users, avatar: azurePeople.avatar, avatarType: azurePeople.avatarType })
      .from(users)
      .leftJoin(azurePeople, eq(azurePeople.id, users.azurePersonId))
      .where(
        and(departmentFilter(users.departmentId, { departmentId }), filter.role ? eq(users.role, filter.role) : undefined),
      )
      .orderBy(asc(sql`lower(${users.displayName})`), asc(users.id));
    return rows.map((r) => ({ user: toDomain(r.user), avatar: storedAvatarUrl(r.avatar, r.avatarType) }));
  }

  async lockAnyDepartment(id: UserId): Promise<User | null> {
    const [row] = await this.exec.select().from(users).where(eq(users.id, id)).limit(1).for('update');
    return row ? toDomain(row) : null;
  }

  async lockInDepartment(departmentId: DepartmentId, id: UserId): Promise<User | null> {
    const [row] = await this.exec
      .select()
      .from(users)
      .where(and(eq(users.id, id), departmentFilter(users.departmentId, { departmentId })))
      .limit(1)
      .for('update');
    return row ? toDomain(row) : null;
  }

  async jobTitleOf(departmentId: DepartmentId, id: UserId): Promise<JobTitleId | null> {
    const [row] = await this.exec
      .select({ jobTitleId: users.jobTitleId })
      .from(users)
      .where(and(eq(users.id, id), departmentFilter(users.departmentId, { departmentId })))
      .limit(1);
    return row?.jobTitleId ? brand<JobTitleId>(row.jobTitleId) : null;
  }

  async lockActiveAdmins(): Promise<UserId[]> {
    const rows = await this.exec
      .select({ id: users.id })
      .from(users)
      .where(sql`${users.isAdmin} and ${users.deactivatedAt} is null`)
      .orderBy(asc(users.id))
      .for('update');
    return rows.map((r) => brand<UserId>(r.id));
  }

  async insert(account: NewAccount): Promise<AccountInsert> {
    try {
      const [row] = await this.exec
        .insert(users)
        .values({
          id: account.id,
          email: account.email,
          displayName: account.displayName,
          role: account.role,
          isAdmin: account.isAdmin,
          departmentId: account.departmentId,
          jobTitleId: account.jobTitleId,
          authProvider: 'local',
          passwordHash: account.passwordHash,
          createdAt: account.now,
          updatedAt: account.now,
        })
        .returning();
      if (!row) throw new Error('insert into users returned no row');
      return { kind: 'created', user: toDomain(row) };
    } catch (e) {
      // The caller rolls the whole transaction back on this answer.
      const why = refusal(e);
      if (why) return { kind: why };
      throw e;
    }
  }

  async insertPending(account: NewPendingAccount): Promise<PendingInsert> {
    try {
      const [row] = await this.exec
        .insert(users)
        .values({
          id: account.id,
          email: account.email,
          displayName: account.displayName,
          role: account.role,
          isAdmin: false,
          departmentId: account.departmentId,
          jobTitleId: account.jobTitleId,
          authProvider: 'local',
          azurePersonId: account.azurePersonId,
          passwordHash: null,
          createdAt: account.now,
          updatedAt: account.now,
        })
        .returning();
      if (!row) throw new Error('insert into users returned no row');
      return { kind: 'created', user: toDomain(row) };
    } catch (e) {
      const why = refusal(e);
      if (why) return { kind: why };
      throw e;
    }
  }

  async deletePending(id: UserId): Promise<'deleted' | 'in_use'> {
    try {
      await this.exec.delete(users).where(and(eq(users.id, id), sql`${users.passwordHash} is null`));
      return 'deleted';
    } catch (e) {
      // The caller rolls the transaction back on this answer.
      if (pgErrorCode(e) === FOREIGN_KEY_VIOLATION) return 'in_use';
      throw e;
    }
  }

  async update(id: UserId, expectedVersion: number, write: AccountWrite, now: Date): Promise<AccountUpdate> {
    try {
      const [row] = await this.exec
        .update(users)
        .set({
          displayName: write.displayName,
          role: write.role,
          isAdmin: write.isAdmin,
          departmentId: write.departmentId,
          jobTitleId: write.jobTitleId,
          deactivatedAt: write.deactivatedAt,
          ...(write.bumpSession ? { sessionEpoch: sql`${users.sessionEpoch} + 1` } : {}),
          version: sql`${users.version} + 1`,
          updatedAt: now,
        })
        .where(and(eq(users.id, id), eq(users.version, expectedVersion)))
        .returning();
      if (row) return { kind: 'updated', user: toDomain(row) };
    } catch (e) {
      if (refusal(e) === 'manager_exists') return { kind: 'manager_exists' };
      throw e;
    }
    const [current] = await this.exec.select({ version: users.version }).from(users).where(eq(users.id, id)).limit(1);
    return current ? { kind: 'stale', currentVersion: current.version } : { kind: 'missing' };
  }

  async setPasswordHash(id: UserId, passwordHash: string, now: Date): Promise<User | null> {
    const [row] = await this.exec
      .update(users)
      .set({
        passwordHash,
        sessionEpoch: sql`${users.sessionEpoch} + 1`,
        version: sql`${users.version} + 1`,
        updatedAt: now,
      })
      .where(eq(users.id, id))
      .returning();
    return row ? toDomain(row) : null;
  }
}
