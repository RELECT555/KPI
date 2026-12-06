import type { Clock } from '../../../platform/clock/index.js';
import {
  ActionForbiddenError,
  type JobTitleChange,
  type JobTitleChangeListener,
  type PermissionChecker,
  type ResetImpact,
  type Viewer,
} from '../../../platform/extensions/index.js';
import type { TxRunner } from '../../../platform/unit-of-work/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import type { JobTitleId, UserId } from '../../../shared/ids/index.js';
import { asResult, err, type Result } from '../../../shared/result/index.js';
import type { ChangeRecorder } from '../../activity/ports/index.js';
import type { ReadJobTitles } from '../../directories/ports/index.js';
import {
  JobTitleUnknownError,
  UserManagerExistsError,
  UserNotEmployeeError,
  UserNotFoundError,
  UserResetConfirmationRequiredError,
  UserVersionConflictError,
} from '../domain/errors.js';
import { isEmployee, type User } from '../domain/user.js';
import { USER_JOB_TITLE_CHANGE } from './extensions/actions.js';
import type { AccountRepository } from './ports.js';

export interface SetJobTitleDeps {
  accounts: AccountRepository;
  jobTitles: ReadJobTitles;
  /** `periods` moves the participant of the active quarter, `reviews` drops the scores (INV-8). */
  listeners: readonly JobTitleChangeListener[];
  checker: PermissionChecker;
  recorder: ChangeRecorder;
  runInTx: TxRunner;
  clock: Clock;
}

export interface SetJobTitleInput {
  jobTitleId: JobTitleId;
  version: number;
  confirmReset: boolean;
}

const sum = (impacts: readonly ResetImpact[]): ResetImpact =>
  impacts.reduce((a, b) => ({ employees: a.employees + b.employees, reviews: a.reviews + b.reviews, items: a.items + b.items }), {
    employees: 0,
    reviews: 0,
    items: 0,
  });

const touchesSomething = (impact: ResetImpact): boolean => impact.employees > 0 || impact.reviews > 0 || impact.items > 0;

// `usersJobTitleSet` — `user.job_title.change`, `version`, `confirmReset` (INV-5,
// INV-8). Only inside the viewer's department and only for an employee. Without
// an active quarter the title just changes and applies from the next one (Q-K15).
// With one, the listeners say what the change resets; the manager confirms it, and
// the title, the participant and the reset commit together or not at all.
export function makeSetJobTitle(deps: SetJobTitleDeps) {
  return async (viewer: Viewer, id: UserId, input: SetJobTitleInput): Promise<Result<User, DomainError>> => {
    if (!(await deps.checker.can(viewer, USER_JOB_TITLE_CHANGE))) return err(new ActionForbiddenError(USER_JOB_TITLE_CHANGE));
    const departmentId = viewer.departmentId;
    // Same answer as for a user of another department (INV-1).
    if (departmentId === null) return err(new UserNotFoundError());

    return asResult(() =>
      deps.runInTx(async (tx) => {
        const accounts = deps.accounts.withTx(tx);
        const before = await accounts.lockInDepartment(departmentId, id);
        if (!before) throw new UserNotFoundError();
        if (!isEmployee(before) || before.jobTitleId === null) throw new UserNotEmployeeError();
        if (before.version !== input.version) throw new UserVersionConflictError(before.version);
        if (!(await deps.jobTitles.find(departmentId, input.jobTitleId))) throw new JobTitleUnknownError();
        // Nothing really changes: nothing is reset, written or recorded.
        if (before.jobTitleId === input.jobTitleId) return before;

        const change: JobTitleChange = {
          departmentId,
          employeeId: id,
          fromJobTitleId: before.jobTitleId,
          toJobTitleId: input.jobTitleId,
        };
        // In order: a transaction is one connection, and `periods` takes the quarter lock first.
        const previews: ResetImpact[] = [];
        for (const listener of deps.listeners) previews.push(await listener.previewInTx(tx, change));
        const impact = sum(previews);
        if (touchesSomething(impact) && !input.confirmReset) throw new UserResetConfirmationRequiredError(impact);

        const outcome = await accounts.update(
          id,
          input.version,
          {
            displayName: before.displayName,
            role: before.role,
            isAdmin: before.isAdmin,
            departmentId: before.departmentId,
            jobTitleId: input.jobTitleId,
            deactivatedAt: before.deactivatedAt,
            bumpSession: false,
          },
          deps.clock.now(),
        );
        if (outcome.kind === 'missing') throw new UserNotFoundError();
        if (outcome.kind === 'stale') throw new UserVersionConflictError(outcome.currentVersion);
        if (outcome.kind === 'manager_exists') throw new UserManagerExistsError();

        for (const listener of deps.listeners) await listener.applyInTx(tx, change);
        await deps.recorder.recordInTx(tx, {
          departmentId,
          recordType: 'user',
          recordId: id,
          recordVersion: outcome.user.version,
          actorId: viewer.id,
          origin: 'user',
          kind: 'updated',
          delta: { jobTitleId: [before.jobTitleId, input.jobTitleId] },
        });
        return outcome.user;
      }),
    );
  };
}
