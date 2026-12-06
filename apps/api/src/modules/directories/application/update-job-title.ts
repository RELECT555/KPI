import type { Clock } from '../../../platform/clock/index.js';
import { ActionForbiddenError, type PermissionChecker, type Viewer } from '../../../platform/extensions/index.js';
import type { TxRunner } from '../../../platform/unit-of-work/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import type { JobTitleId } from '../../../shared/ids/index.js';
import { asResult, err, type Result } from '../../../shared/result/index.js';
import type { ChangeRecorder } from '../../activity/ports/index.js';
import { JobTitleNameTakenError, JobTitleNotFoundError, JobTitleVersionConflictError } from '../domain/errors.js';
import { validateJobTitleName, type JobTitle } from '../domain/job-title.js';
import { locateJobTitle } from './department-scope.js';
import { DIRECTORY_MANAGE } from './extensions/actions.js';
import type { JobTitleRepository } from './ports.js';

export interface UpdateJobTitleDeps {
  jobTitles: JobTitleRepository;
  checker: PermissionChecker;
  recorder: ChangeRecorder;
  runInTx: TxRunner;
  clock: Clock;
}

// `jobTitlesUpdate` — `directory.manage`, `version`. A rename resets NO scores
// (business logic §8): nothing here calls a reset listener.
export function makeUpdateJobTitle(deps: UpdateJobTitleDeps) {
  return async (
    viewer: Viewer,
    id: JobTitleId,
    input: { name: string; version: number },
  ): Promise<Result<JobTitle, DomainError>> => {
    if (!(await deps.checker.can(viewer, DIRECTORY_MANAGE))) return err(new ActionForbiddenError(DIRECTORY_MANAGE));
    const name = validateJobTitleName(input.name);
    if (!name.ok) return name;

    return asResult(() =>
      deps.runInTx(async (tx) => {
        const jobTitles = deps.jobTitles.withTx(tx);
        const before = await locateJobTitle(jobTitles, viewer, id);
        if (!before) throw new JobTitleNotFoundError();
        const outcome = await jobTitles.update(id, { name: name.value, version: input.version, now: deps.clock.now() });
        if (outcome.kind === 'missing') throw new JobTitleNotFoundError();
        if (outcome.kind === 'stale') throw new JobTitleVersionConflictError(outcome.currentVersion);
        if (outcome.kind === 'name_taken') throw new JobTitleNameTakenError();
        await deps.recorder.recordInTx(tx, {
          departmentId: before.departmentId,
          recordType: 'job_title',
          recordId: id,
          recordVersion: outcome.jobTitle.version,
          actorId: viewer.id,
          origin: 'user',
          kind: 'updated',
          delta: before.name === outcome.jobTitle.name ? {} : { name: [before.name, outcome.jobTitle.name] },
        });
        return outcome.jobTitle;
      }),
    );
  };
}
