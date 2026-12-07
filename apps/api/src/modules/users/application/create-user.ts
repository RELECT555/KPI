import type { Clock, IdGenerator } from '../../../platform/clock/index.js';
import { ActionForbiddenError, type PermissionChecker, type Viewer } from '../../../platform/extensions/index.js';
import type { IdempotencyStore } from '../../../platform/idempotency/index.js';
import { runIdempotent, type IdempotencyInput } from '../../../platform/idempotency/run-idempotent.js';
import type { TxRunner } from '../../../platform/unit-of-work/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import { brand, type DepartmentId, type JobTitleId, type UserId } from '../../../shared/ids/index.js';
import { asResult, err, type Result } from '../../../shared/result/index.js';
import type { ChangeRecorder } from '../../activity/ports/index.js';
import { USER_MANAGE, type ReadDepartment } from '../../departments/ports/index.js';
import type { ReadJobTitles } from '../../directories/ports/index.js';
import { checkShape, validateDisplayName } from '../domain/account.js';
import {
  DepartmentUnknownError,
  JobTitleUnknownError,
  UserEmailTakenError,
  UserManagerExistsError,
  UserNotFoundError,
} from '../domain/errors.js';
import { normalizeEmail, type Role, type User } from '../domain/user.js';
import type { AccountRepository, PasswordIssuer } from './ports.js';

export interface CreateUserDeps {
  accounts: AccountRepository;
  departments: ReadDepartment;
  jobTitles: ReadJobTitles;
  passwords: PasswordIssuer;
  checker: PermissionChecker;
  recorder: ChangeRecorder;
  idempotency: IdempotencyStore;
  runInTx: TxRunner;
  clock: Clock;
  ids: IdGenerator;
}

export interface CreateUserInput {
  email: string;
  displayName: string;
  role: Role;
  isAdmin: boolean;
  /** Explicit, `null` = an administrator outside any department (04-contracts §7). */
  departmentId: DepartmentId | null;
  jobTitleId: JobTitleId | null;
}

export interface CreatedUser {
  user: User;
  /** The password in clear, for this response only. `null` on an idempotent replay: nothing but the hash is kept. */
  oneTimePassword: string | null;
}

const OPERATION = 'usersCreate';

// `usersCreate` — `user.manage`, idempotent. The way to make an account that can
// sign in before Microsoft sign-in exists (`teamMemberAdd` makes one without a
// password): it is born with a one-time password that is returned once and stored as a hash.
export function makeCreateUser(deps: CreateUserDeps) {
  return async (viewer: Viewer, input: CreateUserInput, idem: IdempotencyInput): Promise<Result<CreatedUser, DomainError>> => {
    if (!(await deps.checker.can(viewer, USER_MANAGE))) return err(new ActionForbiddenError(USER_MANAGE));
    const displayName = validateDisplayName(input.displayName);
    if (!displayName.ok) return displayName;
    const shape = checkShape({
      role: input.role,
      isAdmin: input.isAdmin,
      departmentId: input.departmentId,
      jobTitleId: input.jobTitleId,
    });
    if (!shape.ok) return shape;
    const email = normalizeEmail(input.email);
    // Hashed before the transaction: it is the slow part and it needs no lock.
    const password = await deps.passwords.issue();

    return asResult(() =>
      deps.runInTx((tx) => {
        const accounts = deps.accounts.withTx(tx);
        return runIdempotent<CreatedUser>(
          deps.idempotency.withTx(tx),
          { userId: viewer.id, operation: OPERATION, ...idem },
          {
            replay: async (reference) => {
              const id = (reference as { userId?: unknown } | null)?.userId;
              const found = typeof id === 'string' ? await accounts.lockAnyDepartment(brand<UserId>(id)) : null;
              if (!found) throw new UserNotFoundError();
              return { user: found, oneTimePassword: null };
            },
            effect: async () => {
              const { departmentId, jobTitleId, role, isAdmin } = shape.value;
              if (departmentId !== null) {
                if (!(await deps.departments.find(departmentId))) throw new DepartmentUnknownError();
                if (jobTitleId !== null && !(await deps.jobTitles.find(departmentId, jobTitleId))) throw new JobTitleUnknownError();
              }
              const outcome = await accounts.insert({
                id: brand<UserId>(deps.ids.uuid()),
                email,
                displayName: displayName.value,
                role,
                isAdmin,
                departmentId,
                jobTitleId,
                passwordHash: password.hash,
                now: deps.clock.now(),
              });
              if (outcome.kind === 'email_taken') throw new UserEmailTakenError();
              if (outcome.kind === 'manager_exists') throw new UserManagerExistsError();
              const user = outcome.user;
              // The password and its hash never reach the history (05-access §8).
              await deps.recorder.recordInTx(tx, {
                departmentId: user.departmentId,
                recordType: 'user',
                recordId: user.id,
                recordVersion: user.version,
                actorId: viewer.id,
                origin: 'user',
                kind: 'created',
                delta: {
                  email: [null, user.email],
                  displayName: [null, user.displayName],
                  role: [null, user.role],
                  isAdmin: [null, user.isAdmin],
                  departmentId: [null, user.departmentId],
                  jobTitleId: [null, user.jobTitleId],
                },
              });
              return { value: { user, oneTimePassword: password.plain }, reference: { userId: user.id } };
            },
          },
        );
      }),
    );
  };
}
