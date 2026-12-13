import type { Clock, IdGenerator } from '../../../platform/clock/index.js';
import { ActionForbiddenError, type PermissionChecker, type Viewer } from '../../../platform/extensions/index.js';
import type { IdempotencyStore } from '../../../platform/idempotency/index.js';
import { runIdempotent, type IdempotencyInput } from '../../../platform/idempotency/run-idempotent.js';
import type { Tx, TxRunner } from '../../../platform/unit-of-work/index.js';
import { ValidationError, type DomainError } from '../../../shared/errors/index.js';
import { brand, type DepartmentId, type JobTitleId, type UserId } from '../../../shared/ids/index.js';
import { asResult, err, type Result } from '../../../shared/result/index.js';
import type { ChangeRecorder } from '../../activity/ports/index.js';
import { USER_MANAGE, type ReadDepartment } from '../../departments/ports/index.js';
import type { ReadJobTitles } from '../../directories/ports/index.js';
import { checkShape } from '../domain/account.js';
import {
  AzurePersonNotFoundError,
  DepartmentUnknownError,
  JobTitleUnknownError,
  UserManagerExistsError,
  UserNotFoundError,
} from '../domain/errors.js';
import { normalizeEmail, type Role, type User } from '../domain/user.js';
import { TEAM_MEMBER_ADD } from './extensions/actions.js';
import type { AccountRepository, AzurePeopleRepository } from './ports.js';

export interface AddTeamMemberDeps {
  accounts: AccountRepository;
  onEmployeeAddedInTx?: (tx: Tx, employee: { departmentId: DepartmentId; id: UserId; jobTitleId: JobTitleId }) => Promise<void>;
  people: AzurePeopleRepository;
  departments: ReadDepartment;
  jobTitles: ReadJobTitles;
  checker: PermissionChecker;
  recorder: ChangeRecorder;
  idempotency: IdempotencyStore;
  runInTx: TxRunner;
  clock: Clock;
  ids: IdGenerator;
}

export interface AddTeamMemberInput {
  azurePersonId: string;
  role: Role;
  jobTitleId?: string;
  /** Only an administrator chooses; for anyone else it is ignored (04-contracts §7). */
  departmentId?: string;
}

const OPERATION = 'teamMemberAdd';

// `teamMemberAdd` — `team.member.add`, idempotent; the role `manager` needs
// `user.manage` on top. Makes a PENDING user (no password) of a person of the
// Azure cache, in the viewer's department, with the Azure name and e-mail. A
// person who is hidden (linked already, or with the e-mail of any user) is as
// unknown as a missing one: `azure_person.not_found` (INV-1).
export function makeAddTeamMember(deps: AddTeamMemberDeps) {
  return async (viewer: Viewer, input: AddTeamMemberInput, idem: IdempotencyInput): Promise<Result<User, DomainError>> => {
    if (!(await deps.checker.can(viewer, TEAM_MEMBER_ADD))) return err(new ActionForbiddenError(TEAM_MEMBER_ADD));
    if (input.role === 'manager' && !(await deps.checker.can(viewer, USER_MANAGE))) return err(new ActionForbiddenError(USER_MANAGE));

    // An administrator names the department; everyone else works in their own.
    const chosen = input.departmentId === undefined ? null : brand<DepartmentId>(input.departmentId);
    const named = viewer.isAdmin ? (chosen ?? viewer.departmentId) : viewer.departmentId;
    if (named === null) {
      return err(new ValidationError('Invalid departmentId: required', { field: 'departmentId', rule: 'required' }, 'validation.invalid'));
    }
    const departmentId = named;
    const shape = checkShape({
      role: input.role,
      isAdmin: false,
      departmentId,
      jobTitleId: input.jobTitleId === undefined ? null : brand<JobTitleId>(input.jobTitleId),
    });
    if (!shape.ok) return shape;

    return asResult(() =>
      deps.runInTx((tx) => {
        const accounts = deps.accounts.withTx(tx);
        return runIdempotent<User>(
          deps.idempotency.withTx(tx),
          { userId: viewer.id, operation: OPERATION, ...idem },
          {
            replay: async (reference) => {
              const id = (reference as { userId?: unknown } | null)?.userId;
              const found = typeof id === 'string' ? await accounts.lockAnyDepartment(brand<UserId>(id)) : null;
              if (!found) throw new UserNotFoundError();
              return found;
            },
            effect: async () => {
              const person = await deps.people.withTx(tx).findAddable(input.azurePersonId);
              if (!person) throw new AzurePersonNotFoundError();
              if (viewer.isAdmin && !(await deps.departments.find(departmentId))) throw new DepartmentUnknownError();
              const { jobTitleId } = shape.value;
              if (jobTitleId !== null && !(await deps.jobTitles.find(departmentId, jobTitleId))) throw new JobTitleUnknownError();

              const outcome = await accounts.insertPending({
                id: brand<UserId>(deps.ids.uuid()),
                email: normalizeEmail(person.email),
                displayName: person.name,
                role: input.role,
                departmentId,
                jobTitleId,
                azurePersonId: person.id,
                now: deps.clock.now(),
              });
              // A race for the same person or e-mail is the same answer as "hidden".
              if (outcome.kind === 'email_taken') throw new AzurePersonNotFoundError();
              if (outcome.kind === 'manager_exists') throw new UserManagerExistsError();
              const user = outcome.user;
              if (user.role === 'employee' && jobTitleId !== null) {
                await deps.onEmployeeAddedInTx?.(tx, { departmentId, id: user.id, jobTitleId });
              }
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
                  departmentId: [null, user.departmentId],
                  jobTitleId: [null, user.jobTitleId],
                  azurePersonId: [null, person.id],
                },
              });
              return { value: user, reference: { userId: user.id } };
            },
          },
        );
      }),
    );
  };
}
