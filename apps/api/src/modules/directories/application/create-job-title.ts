import type { Clock, IdGenerator } from '../../../platform/clock/index.js';
import {
  ActionForbiddenError,
  scopeDepartment,
  type PermissionChecker,
  type Viewer,
} from '../../../platform/extensions/index.js';
import type { IdempotencyStore } from '../../../platform/idempotency/index.js';
import { runIdempotent, type IdempotencyInput } from '../../../platform/idempotency/run-idempotent.js';
import type { TxRunner } from '../../../platform/unit-of-work/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import { brand, type DepartmentId, type JobTitleId } from '../../../shared/ids/index.js';
import { asResult, err, type Result } from '../../../shared/result/index.js';
import type { ChangeRecorder } from '../../activity/ports/index.js';
import type { ReadDepartment } from '../../departments/ports/index.js';
import {
  DepartmentRequiredError,
  JobTitleNameTakenError,
  JobTitleNotFoundError,
  UnknownDepartmentError,
} from '../domain/errors.js';
import { validateJobTitleName, type JobTitle } from '../domain/job-title.js';
import { DIRECTORY_MANAGE } from './extensions/actions.js';
import type { JobTitleRepository } from './ports.js';

export interface CreateJobTitleDeps {
  jobTitles: JobTitleRepository;
  departments: ReadDepartment;
  checker: PermissionChecker;
  recorder: ChangeRecorder;
  idempotency: IdempotencyStore;
  runInTx: TxRunner;
  clock: Clock;
  ids: IdGenerator;
}

const OPERATION = 'jobTitlesCreate';

// `jobTitlesCreate` — `directory.manage`, idempotent. `departmentId` counts only
// for an administrator; for a manager it is ignored (05-access §1).
export function makeCreateJobTitle(deps: CreateJobTitleDeps) {
  return async (
    viewer: Viewer,
    input: { name: string; departmentId?: DepartmentId },
    idem: IdempotencyInput,
  ): Promise<Result<JobTitle, DomainError>> => {
    if (!(await deps.checker.can(viewer, DIRECTORY_MANAGE))) return err(new ActionForbiddenError(DIRECTORY_MANAGE));
    const name = validateJobTitleName(input.name);
    if (!name.ok) return name;
    const departmentId = scopeDepartment(viewer, input.departmentId);
    if (departmentId === null) return err(new DepartmentRequiredError());

    return asResult(() =>
      deps.runInTx((tx) => {
        const jobTitles = deps.jobTitles.withTx(tx);
        return runIdempotent(
          deps.idempotency.withTx(tx),
          { userId: viewer.id, operation: OPERATION, ...idem },
          {
            replay: async (reference) => {
              const id = (reference as { jobTitleId?: unknown } | null)?.jobTitleId;
              const found = typeof id === 'string' ? await jobTitles.findAnyDepartment(brand<JobTitleId>(id)) : null;
              if (!found) throw new JobTitleNotFoundError();
              return found;
            },
            effect: async () => {
              if (!(await deps.departments.find(departmentId))) throw new UnknownDepartmentError();
              const created = await jobTitles.insert({
                id: brand<JobTitleId>(deps.ids.uuid()),
                departmentId,
                name: name.value,
                now: deps.clock.now(),
              });
              if (!created) throw new JobTitleNameTakenError();
              await deps.recorder.recordInTx(tx, {
                departmentId,
                recordType: 'job_title',
                recordId: created.id,
                recordVersion: created.version,
                actorId: viewer.id,
                origin: 'user',
                kind: 'created',
                delta: { name: [null, created.name] },
              });
              return { value: created, reference: { jobTitleId: created.id } };
            },
          },
        );
      }),
    );
  };
}
