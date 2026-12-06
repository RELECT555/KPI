import type { Clock } from '../../../platform/clock/index.js';
import { ActionForbiddenError, type PermissionChecker, type Viewer } from '../../../platform/extensions/index.js';
import type { TxRunner } from '../../../platform/unit-of-work/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import type { UserId } from '../../../shared/ids/index.js';
import { asResult, err, type Result } from '../../../shared/result/index.js';
import type { ChangeRecorder } from '../../activity/ports/index.js';
import { USER_MANAGE, type ReadDepartment } from '../../departments/ports/index.js';
import type { ReadJobTitles } from '../../directories/ports/index.js';
import {
  accountDelta,
  applyPatch,
  dropsAdministrator,
  validateDisplayName,
  type AccountChange,
  type AccountPatch,
} from '../domain/account.js';
import {
  DepartmentUnknownError,
  JobTitleUnknownError,
  UserLastAdminError,
  UserManagerExistsError,
  UserNotFoundError,
  UserVersionConflictError,
} from '../domain/errors.js';
import type { User } from '../domain/user.js';
import type { AccountRepository } from './ports.js';

export interface UpdateUserDeps {
  accounts: AccountRepository;
  departments: ReadDepartment;
  jobTitles: ReadJobTitles;
  checker: PermissionChecker;
  recorder: ChangeRecorder;
  runInTx: TxRunner;
  clock: Clock;
}

export type UpdateUserInput = AccountPatch & { version: number };

// `usersUpdate` — `user.manage`, `version` (INV-5). Name, role, administrator
// right, department (only for someone who has none yet), deactivation. Every
// protection of 05-access §8 lives here, under the lock of the rows it reads.
export function makeUpdateUser(deps: UpdateUserDeps) {
  return async (viewer: Viewer, id: UserId, input: UpdateUserInput): Promise<Result<User, DomainError>> => {
    if (!(await deps.checker.can(viewer, USER_MANAGE))) return err(new ActionForbiddenError(USER_MANAGE));
    let patch: AccountPatch = input;
    if (input.displayName !== undefined) {
      const name = validateDisplayName(input.displayName);
      if (!name.ok) return name;
      patch = { ...patch, displayName: name.value };
    }

    return asResult(() =>
      deps.runInTx(async (tx) => {
        const accounts = deps.accounts.withTx(tx);
        // Addressed by id alone: an INV-1 exception of the administrator (04-contracts §7).
        const before = await accounts.lockAnyDepartment(id);
        if (!before) throw new UserNotFoundError();
        if (before.version !== input.version) throw new UserVersionConflictError(before.version);

        const after = applyPatch(before, patch);
        if (!after.ok) throw after.error;
        const delta = accountDelta(before, after.value);
        if (Object.keys(delta).length === 0) return before;

        await assertReferences(deps, before, after.value);
        if (dropsAdministrator(before, after.value)) {
          // Locked in id order, so two administrators removing each other take turns and the second one sees the first.
          const admins = await accounts.lockActiveAdmins();
          if (!admins.some((admin) => admin !== before.id)) throw new UserLastAdminError();
        }

        const now = deps.clock.now();
        const newlyDeactivated = after.value.deactivated && before.deactivatedAt === null;
        const outcome = await accounts.update(
          id,
          input.version,
          {
            displayName: after.value.displayName,
            role: after.value.role,
            isAdmin: after.value.isAdmin,
            departmentId: after.value.departmentId,
            jobTitleId: after.value.jobTitleId,
            deactivatedAt: after.value.deactivated ? (before.deactivatedAt ?? now) : null,
            bumpSession: newlyDeactivated,
          },
          now,
        );
        if (outcome.kind === 'missing') throw new UserNotFoundError();
        if (outcome.kind === 'stale') throw new UserVersionConflictError(outcome.currentVersion);
        if (outcome.kind === 'manager_exists') throw new UserManagerExistsError();
        await deps.recorder.recordInTx(tx, {
          departmentId: outcome.user.departmentId,
          recordType: 'user',
          recordId: outcome.user.id,
          recordVersion: outcome.user.version,
          actorId: viewer.id,
          origin: 'user',
          kind: 'updated',
          delta,
        });
        return outcome.user;
      }),
    );
  };
}

/** A department or a job title that arrives with the patch must exist, and the title must be this department's (INV-1). */
async function assertReferences(deps: UpdateUserDeps, before: User, after: AccountChange): Promise<void> {
  const departmentId = after.departmentId;
  if (departmentId === null) return;
  if (departmentId !== before.departmentId && !(await deps.departments.find(departmentId))) throw new DepartmentUnknownError();
  if (after.jobTitleId !== null && after.jobTitleId !== before.jobTitleId) {
    if (!(await deps.jobTitles.find(departmentId, after.jobTitleId))) throw new JobTitleUnknownError();
  }
}

