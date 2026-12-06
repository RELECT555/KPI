import type { Viewer } from '../../../platform/extensions/index.js';
import type { Tx } from '../../../platform/unit-of-work/index.js';
import type { DepartmentId, JobTitleId, UserId } from '../../../shared/ids/index.js';

// Public surface of `users` for modules that list it in `deps`
// (docs/architecture/module-graph.json). Narrow, named by need.

/** The row of a user as `access` needs it to answer "what may they do". */
export interface ViewerAccount {
  id: UserId;
  /** Read by `access` ONLY: no use-case branches on it (05-access §1). */
  role: 'employee' | 'manager';
  isAdmin: boolean;
  /** `null` only for an administrator outside any department. */
  departmentId: DepartmentId | null;
  deactivated: boolean;
}

/**
 * The fresh row of the caller, read on every request: rights are computed from
 * it and never cached beyond the request (05-access §1). `null` = unknown user.
 */
export interface ReadViewerAccount {
  find(id: UserId): Promise<ViewerAccount | null>;
}

/** An employee as `periods` needs them to form a quarter. */
export interface EmployeeDto {
  id: UserId;
  jobTitleId: JobTitleId;
}

/**
 * The employees a new quarter is made of: role `employee`, not deactivated, one
 * department (INV-1). Managers and administrators are never in it. Read in the
 * transaction of the quarter, so the roster and the quarter are one snapshot.
 */
export interface ReadDepartmentEmployees {
  listActiveEmployeesInTx(tx: Tx, departmentId: DepartmentId): Promise<EmployeeDto[]>;
}

/** The name and the version of an employee, as `reviews` shows them next to an assessment. */
export interface EmployeeProfileDto {
  id: UserId;
  displayName: string;
  /** `users.version`: a job-title change needs it (`usersJobTitleSet`). */
  version: number;
}

/**
 * Profiles of employees of ONE department (INV-1): an id of another department
 * is not returned, exactly like an unknown one.
 */
export interface ReadEmployeeProfiles {
  findMany(departmentId: DepartmentId, ids: readonly UserId[]): Promise<EmployeeProfileDto[]>;
}

/**
 * The job title of one person of one department (INV-1): `metrics` assigns by
 * title and must not know the table. `null` = no such person there, or no title.
 */
export interface ReadUserJobTitle {
  find(departmentId: DepartmentId, userId: UserId): Promise<JobTitleId | null>;
}

export type { AzurePersonDto } from '../domain/azure-person.js';

/** An account as the invitation flow sees it: enough to decide whether it may be invited and to sign it in. */
export interface InviteeDto {
  id: UserId;
  email: string;
  displayName: string;
  departmentId: DepartmentId | null;
  isAdmin: boolean;
  /** Not deactivated. */
  active: boolean;
  /** `false` = still waiting for the invitation. */
  hasPassword: boolean;
  sessionEpoch: number;
}

/**
 * The accounts `invites` works with. `setPasswordInTx` is the one write: it sets the
 * password of an account that has none, in the transaction of the acceptance, and
 * answers `false` (nothing written) when someone got there first.
 */
export interface InviteeAccounts {
  find(id: UserId): Promise<InviteeDto | null>;
  /** Several at once, for a list of invitations; unknown ids are left out. */
  findMany(ids: readonly UserId[]): Promise<InviteeDto[]>;
  /** The caller as a use-case sees them, read fresh; `null` = unknown user. */
  viewerOf(id: UserId): Promise<Viewer | null>;
  setPasswordInTx(tx: Tx, id: UserId, passwordHash: string): Promise<boolean>;
}

/**
 * The account of the first administrator, made by `invite-admin` (05-access §6).
 * Finds the account by e-mail or creates it: administrator outside any department,
 * no job title, no password. An existing account is NEVER changed: the caller reads
 * `isAdmin` and `hasPassword` and decides.
 */
export interface AdminProvisioning {
  ensurePendingAdminInTx(tx: Tx, input: { email: string; displayName: string }): Promise<{ id: UserId; hasPassword: boolean; isAdmin: boolean }>;
}
