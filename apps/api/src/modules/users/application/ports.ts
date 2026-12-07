import type { TxScoped } from '../../../platform/unit-of-work/index.js';
import type { DepartmentId, JobTitleId, UserId } from '../../../shared/ids/index.js';
import type { AccountShape } from '../domain/account.js';
import type { AvatarImage, AzurePersonDto, AzurePersonListItem, AzurePersonRecord, GraphUser } from '../domain/azure-person.js';
import type { Role, User } from '../domain/user.js';

export interface UserRepository {
  /** By id, for `self` reads, sessions and sign-in: never a way to browse people. */
  findById(id: UserId): Promise<User | null>;
  /** By normalized email, with the hash: only the local provider asks. `null` while no password is set. */
  findLocalCredentials(email: string): Promise<{ id: UserId; passwordHash: string } | null>;
  /** "Sign out everywhere": every issued token stops verifying at once. */
  bumpSessionEpoch(id: UserId): Promise<void>;
}

/** What an account administrator may write; every field is already checked by the domain. */
export interface AccountWrite {
  displayName: string;
  role: Role;
  isAdmin: boolean;
  departmentId: DepartmentId | null;
  jobTitleId: JobTitleId | null;
  /** The moment of deactivation, kept as it was while it lasts; `null` = active. */
  deactivatedAt: Date | null;
  /** Sign out everywhere: a deactivated person must not come back with an old token. */
  bumpSession: boolean;
}

export interface NewAccount extends AccountShape {
  id: UserId;
  email: string;
  displayName: string;
  passwordHash: string;
  now: Date;
}

export type AccountInsert = { kind: 'created'; user: User } | { kind: 'email_taken' } | { kind: 'manager_exists' };

/** A person from the directory becoming a pending member of a department (`teamMemberAdd`). */
export interface NewPendingAccount {
  id: UserId;
  email: string;
  displayName: string;
  role: Role;
  departmentId: DepartmentId;
  jobTitleId: JobTitleId | null;
  azurePersonId: string;
  now: Date;
}

/** `email_taken` also covers a person linked meanwhile: both are "not available" (INV-1). */
export type PendingInsert = { kind: 'created'; user: User } | { kind: 'email_taken' } | { kind: 'manager_exists' };

export type AccountUpdate =
  | { kind: 'updated'; user: User }
  | { kind: 'stale'; currentVersion: number }
  | { kind: 'missing' }
  | { kind: 'manager_exists' };

/**
 * A person of the roster: the account and the picture kept for the directory person they are linked to
 * (a `data:` URL), `null` while there is none or the account was never linked. The picture is a read-side
 * addition: it is not part of `User`, so no write path loads it.
 */
export interface RosterEntry {
  readonly user: User;
  readonly avatar: string | null;
}

/**
 * Account administration (`usersList`, `usersCreate`, `usersUpdate`,
 * `usersPasswordReset`, `usersJobTitleSet`). Kept apart from `UserRepository`,
 * which sign-in and the session use: those reads must stay narrow.
 */
export interface AccountRepository extends TxScoped<AccountRepository> {
  /** Everyone of the department, deactivated and pending included, each with their picture; `role` narrows. INV-1: the department is the first argument. */
  listInDepartment(departmentId: DepartmentId, filter: { role?: Role }): Promise<RosterEntry[]>;
  /** INV-1 exception: the by-id routes of an administrator (04-contracts §7). Locks the row. */
  lockAnyDepartment(id: UserId): Promise<User | null>;
  /** The by-id route of a manager: a user of another department is as missing as an unknown one. Locks the row. */
  lockInDepartment(departmentId: DepartmentId, id: UserId): Promise<User | null>;
  /** The job title of one person, only if they belong to the department (INV-1); `null` = not found or none (a manager has no title). */
  jobTitleOf(departmentId: DepartmentId, id: UserId): Promise<JobTitleId | null>;
  /** Locks every active administrator, in id order, and returns their ids: the guard of `user.last_admin`. */
  lockActiveAdmins(): Promise<UserId[]>;
  insert(account: NewAccount): Promise<AccountInsert>;
  /** A team member added from the directory: no password yet (pending), linked to the person. */
  insertPending(account: NewPendingAccount): Promise<PendingInsert>;
  /** Deletes a user who has no password; `in_use` = something still refers to the row (FK). */
  deletePending(id: UserId): Promise<'deleted' | 'in_use'>;
  /** `UPDATE … WHERE version = $expected`; the outcome tells why nothing was written. */
  update(id: UserId, expectedVersion: number, write: AccountWrite, now: Date): Promise<AccountUpdate>;
  /** The password hash only; also signs the person out everywhere. `null` = no such user. */
  setPasswordHash(id: UserId, passwordHash: string, now: Date): Promise<User | null>;
}

/** The one-time password of an account: made and hashed outside the transaction, shown once. */
export interface PasswordIssuer {
  /** A fresh random password and its hash. The plain text leaves the process once, in the response. */
  issue(): Promise<{ plain: string; hash: string }>;
}

/**
 * The people of the Azure directory, straight from the network: the only thing here that is slow and may fail.
 * The organization and the PAT are the caller's own, typed for this one read: the token is kept nowhere.
 */
export interface AzureCredentials {
  /** The organization NAME, as in `dev.azure.com/<name>`. */
  organization: string;
  pat: string;
}

export interface AzurePeopleSource {
  fetchPeople(credentials: AzureCredentials): Promise<readonly GraphUser[]>;
  /** The picture of one person as Azure sent it; `null` = Azure has none. Any failure throws. */
  fetchAvatar(credentials: AzureCredentials, descriptor: string): Promise<Uint8Array | null>;
}

/** The cache of Azure people (`azure_people`). */
export interface AzurePeopleRepository extends TxScoped<AzurePeopleRepository> {
  upsertAll(people: AzurePersonRecord[], at: Date): Promise<void>;
  /** People not in `descriptors` stop being offered; the rows stay for their links. */
  deactivateMissing(descriptors: string[], at: Date): Promise<void>;
  /**
   * Active people not yet linked to an account AND whose e-mail is not any
   * user's, in any department (INV-1): hidden ones are not in the list at all.
   * Keyset by `(lower(name), id)`.
   */
  listAddable(q: { search: string | null; limit: number; cursor: string | null }): Promise<{ items: AzurePersonListItem[]; nextCursor: string | null }>;
  /** Descriptors of active people whose picture was never asked for, or not since `staleBefore`. */
  listNeedingAvatar(staleBefore: Date): Promise<string[]>;
  /** The picture (`null` = asked, none) of one person, and the moment it was asked. */
  saveAvatar(descriptor: string, image: AvatarImage | null, at: Date): Promise<void>;
  /** One addable person by id; `null` = unknown, linked, inactive or hidden: all the same. */
  findAddable(id: string): Promise<AzurePersonDto | null>;
}
