import { DEPARTMENT_A } from '../../../platform/extensions/testing/index.js';
import { brand, type JobTitleId, type UserId } from '../../../shared/ids/index.js';
import type { User } from '../domain/user.js';
import type { AccountRepository, PasswordIssuer } from './ports.js';

// Literal fake for use-case tests: a test overrides what it needs, every other
// method throws so an unexpected call is loud.
export function fakeAccountRepository(overrides: Partial<AccountRepository> = {}): AccountRepository {
  const proxy: AccountRepository = new Proxy({} as AccountRepository, {
    get(_t, key) {
      if (key === 'withTx') return () => proxy;
      if (key in overrides) return overrides[key as keyof AccountRepository];
      if (key === 'then') return undefined;
      return () => {
        throw new Error(`AccountRepository.${String(key)} was not expected to be called`);
      };
    },
  });
  return proxy;
}

export const userId = (n: number): UserId => brand<UserId>(`00000000-0000-4000-8000-${String(n).padStart(12, '0')}`);
export const jobTitleId = (n: number): JobTitleId => brand<JobTitleId>(`00000000-0000-4000-8000-0000000d${String(n).padStart(4, '0')}`);

export const employee = (n: number, overrides: Partial<User> = {}): User => ({
  id: userId(n),
  email: `employee${n}@example.test`,
  displayName: `Employee ${n}`,
  role: 'employee',
  isAdmin: false,
  departmentId: DEPARTMENT_A,
  jobTitleId: jobTitleId(1),
  authProvider: 'local',
  hasPassword: true,
  sessionEpoch: 0,
  deactivatedAt: null,
  version: 1,
  ...overrides,
});

export const manager = (n: number, overrides: Partial<User> = {}): User =>
  employee(n, { role: 'manager', jobTitleId: null, ...overrides });

export const admin = (n: number, overrides: Partial<User> = {}): User =>
  employee(n, { isAdmin: true, departmentId: null, jobTitleId: null, ...overrides });

/** A deterministic issuer: the plain text is `plain-<n>`, the hash `hash-<n>`. */
export function countingPasswords(): PasswordIssuer & { issued: number } {
  const issuer = {
    issued: 0,
    async issue() {
      issuer.issued += 1;
      return { plain: `plain-${issuer.issued}`, hash: `hash-${issuer.issued}` };
    },
  };
  return issuer;
}
