import type { AuthIdentityPort, ProviderRegistry, SessionTokens } from '../../platform/auth/index.js';
import type { Clock, IdGenerator } from '../../platform/clock/index.js';
import type { CurrentPeriodReader, JobTitleChangeListener, PermissionChecker } from '../../platform/extensions/index.js';
import type { IdempotencyStore } from '../../platform/idempotency/index.js';
import type { Tx, TxRunner } from '../../platform/unit-of-work/index.js';
import type { ChangeRecorder } from '../activity/ports/index.js';
import type { ReadDepartment } from '../departments/ports/index.js';
import type { ReadJobTitles } from '../directories/ports/index.js';
import { makeAddTeamMember } from './application/add-team-member.js';
import { makeCreateUser } from './application/create-user.js';
import { makeGetMe } from './application/get-me.js';
import { makeAuthIdentity, makeReadViewerAccount } from './application/identity.js';
import { makeListAzurePeople } from './application/list-azure-people.js';
import { makeListUsers } from './application/list-users.js';
import { makeLogIn } from './application/log-in.js';
import type { AccountRepository, AzurePeopleRepository, AzurePeopleSource, PasswordIssuer, UserRepository } from './application/ports.js';
import { makeReadUserJobTitle } from './application/read-user-job-title.js';
import { makeRemoveTeamMember } from './application/remove-team-member.js';
import { makeResetUserPassword } from './application/reset-user-password.js';
import { makeSetJobTitle } from './application/set-job-title.js';
import { makeSignOut } from './application/sign-out.js';
import { makeSyncAzurePeople } from './application/sync-azure-people.js';
import { makeUpdateUser } from './application/update-user.js';
import type { DepartmentId, JobTitleId, UserId } from '../../shared/ids/index.js';
import type { ReadUserJobTitle, ReadViewerAccount } from './ports/index.js';

export { DrizzleAzurePeopleRepository } from './adapters/outbound/drizzle-azure-people-repository.js';
export { makeAzurePeopleSource } from './adapters/outbound/azure-people-source.js';
export { DrizzleAccountRepository } from './adapters/outbound/drizzle-account-repository.js';
export { scryptPasswordIssuer } from './adapters/outbound/scrypt-password-issuer.js';
export { registerAccountRoutes } from './adapters/inbound/account-routes.js';
export { registerAzureRoutes } from './adapters/inbound/azure-routes.js';
export { registerTeamRoutes } from './adapters/inbound/team-routes.js';
export { DrizzleDepartmentEmployees } from './adapters/outbound/drizzle-department-employees.js';
export { DrizzleEmployeeProfiles } from './adapters/outbound/drizzle-employee-profiles.js';
export { DrizzleUserRepository } from './adapters/outbound/drizzle-user-repository.js';
export { registerUserRoutes } from './adapters/inbound/routes.js';

/** Identity for platform/auth: built before the providers that need it. */
export const buildAuthIdentity = (users: UserRepository): AuthIdentityPort => makeAuthIdentity({ users });

export function buildUsersModule(deps: {
  users: UserRepository;
  departments: ReadDepartment;
  jobTitles: ReadJobTitles;
  providers: ProviderRegistry;
  sessions: SessionTokens;
  currentPeriod?: CurrentPeriodReader;
}) {
  return {
    logIn: makeLogIn(deps),
    signOut: makeSignOut(deps),
    getMe: makeGetMe(deps),
    readViewerAccount: makeReadViewerAccount(deps) satisfies ReadViewerAccount,
  };
}

/** Port `ReadUserJobTitle` for `metrics`; built from the repository alone, before the modules that need it. */
export const buildReadUserJobTitle = (accounts: AccountRepository): ReadUserJobTitle => makeReadUserJobTitle({ accounts });

/**
 * Account administration: apart from `buildUsersModule` because it needs the
 * permission checker, and `access` is built from the sign-in half of `users`.
 */
export function buildUserAccountsModule(deps: {
  accounts: AccountRepository;
  departments: ReadDepartment;
  jobTitles: ReadJobTitles;
  passwords: PasswordIssuer;
  /** `periods` moves the participant of the active quarter, `reviews` drops the scores (INV-8). */
  listeners: readonly JobTitleChangeListener[];
  checker: PermissionChecker;
  recorder: ChangeRecorder;
  idempotency: IdempotencyStore;
  runInTx: TxRunner;
  clock: Clock;
  ids: IdGenerator;
}) {
  return {
    listUsers: makeListUsers(deps),
    createUser: makeCreateUser(deps),
    updateUser: makeUpdateUser(deps),
    resetUserPassword: makeResetUserPassword(deps),
    setJobTitle: makeSetJobTitle(deps),
  };
}

/**
 * People from the Azure directory and the team made of them (`azurePeopleSync`,
 * `azurePeopleList`, `teamMemberAdd`, `teamMemberRemove`). `source` is the only part
 * that touches the network and is called outside every transaction.
 */
export function buildTeamModule(deps: {
  onEmployeeAddedInTx?: (tx: Tx, employee: { departmentId: DepartmentId; id: UserId; jobTitleId: JobTitleId }) => Promise<void>;
  accounts: AccountRepository;
  people: AzurePeopleRepository;
  source: AzurePeopleSource;
  departments: ReadDepartment;
  jobTitles: ReadJobTitles;
  checker: PermissionChecker;
  recorder: ChangeRecorder;
  idempotency: IdempotencyStore;
  runInTx: TxRunner;
  clock: Clock;
  ids: IdGenerator;
}) {
  return {
    syncAzurePeople: makeSyncAzurePeople(deps),
    listAzurePeople: makeListAzurePeople(deps),
    addTeamMember: makeAddTeamMember(deps),
    removeTeamMember: makeRemoveTeamMember(deps),
  };
}

