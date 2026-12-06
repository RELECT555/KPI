import type { AuthIdentityPort, ProviderRegistry, SessionTokens } from '../../platform/auth/index.js';
import type { CurrentPeriodReader } from '../../platform/extensions/index.js';
import type { ReadDepartment } from '../departments/ports/index.js';
import type { ReadJobTitles } from '../directories/ports/index.js';
import { makeGetMe } from './application/get-me.js';
import { makeAuthIdentity, makeReadViewerAccount } from './application/identity.js';
import { makeLogIn } from './application/log-in.js';
import type { UserRepository } from './application/ports.js';
import { makeSignOut } from './application/sign-out.js';
import type { ReadViewerAccount } from './ports/index.js';

export { DrizzleDepartmentEmployees } from './adapters/outbound/drizzle-department-employees.js';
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
