import { ActionForbiddenError, type PermissionChecker, type Viewer } from '../../../platform/extensions/index.js';
import type { TxRunner } from '../../../platform/unit-of-work/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import type { JobTitleId } from '../../../shared/ids/index.js';
import { asResult, err, type Result } from '../../../shared/result/index.js';
import type { ChangeRecorder } from '../../activity/ports/index.js';
import { JobTitleInUseError, JobTitleNotFoundError, JobTitleVersionConflictError } from '../domain/errors.js';
import { locateJobTitle } from './department-scope.js';
import { DIRECTORY_MANAGE } from './extensions/actions.js';
import type { JobTitleRepository } from './ports.js';

export interface DeleteJobTitleDeps {
  jobTitles: JobTitleRepository;
  checker: PermissionChecker;
  recorder: ChangeRecorder;
  runInTx: TxRunner;
}

// `jobTitlesDelete` — `directory.manage`, `version`. A title that an employee or
// a metric still refers to stays: the foreign keys say so (`job_title.in_use`),
// which also holds against a concurrent assignment.
export function makeDeleteJobTitle(deps: DeleteJobTitleDeps) {
  return async (viewer: Viewer, id: JobTitleId, version: number): Promise<Result<void, DomainError>> => {
    if (!(await deps.checker.can(viewer, DIRECTORY_MANAGE))) return err(new ActionForbiddenError(DIRECTORY_MANAGE));

    return asResult(() =>
      deps.runInTx(async (tx) => {
        const jobTitles = deps.jobTitles.withTx(tx);
        const before = await locateJobTitle(jobTitles, viewer, id);
        if (!before) throw new JobTitleNotFoundError();
        const outcome = await jobTitles.delete(id, version);
        if (outcome.kind === 'missing') throw new JobTitleNotFoundError();
        if (outcome.kind === 'stale') throw new JobTitleVersionConflictError(outcome.currentVersion);
        if (outcome.kind === 'in_use') throw new JobTitleInUseError();
        await deps.recorder.recordInTx(tx, {
          departmentId: before.departmentId,
          recordType: 'job_title',
          recordId: id,
          recordVersion: null,
          actorId: viewer.id,
          origin: 'user',
          kind: 'deleted',
          delta: { name: [before.name, null] },
        });
      }),
    );
  };
}
