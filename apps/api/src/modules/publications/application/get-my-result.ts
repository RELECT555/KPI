import { ActionForbiddenError, type PermissionChecker, type Viewer } from '../../../platform/extensions/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import type { PeriodId } from '../../../shared/ids/index.js';
import { asResult, err, type Result } from '../../../shared/result/index.js';
import type { ReadPeriods } from '../../periods/ports/index.js';
import type { ReadOwnReviewStatus } from '../../reviews/ports/index.js';
import { ResultsNotFoundError } from '../domain/errors.js';
import { toPublishedResult, type MyResultDto } from './dto.js';
import { RESULTS_READ_OWN } from './extensions/actions.js';
import type { SnapshotRepository } from './ports.js';

export interface GetMyResultDeps {
  snapshots: SnapshotRepository;
  periods: ReadPeriods;
  ownStatus: ReadOwnReviewStatus;
  checker: PermissionChecker;
}

// `resultsMe` — `results.read.own`. INV-3 by construction, in both branches:
//   - a published quarter is read from the viewer's OWN snapshot row (`employee_id =
//     viewer.id` is in the SQL): the percent, the breakdown and the manager's comment are
//     what was frozen at publication;
//   - before publication the only thing asked of `reviews` is the STATUS of the viewer's
//     review (`ReadOwnReviewStatus`), and the answer type has no field for anything else.
// A foreign quarter, an unknown one and one the viewer takes no part in are one 404 (INV-1).
export function makeGetMyResult(deps: GetMyResultDeps) {
  return async (viewer: Viewer, periodId: PeriodId): Promise<Result<MyResultDto, DomainError>> => {
    if (!(await deps.checker.can(viewer, RESULTS_READ_OWN))) return err(new ActionForbiddenError(RESULTS_READ_OWN));
    const departmentId = viewer.departmentId;
    if (departmentId === null) return err(new ResultsNotFoundError());

    return asResult(async (): Promise<MyResultDto> => {
      const period = await deps.periods.find(departmentId, periodId);
      if (!period) throw new ResultsNotFoundError();
      if (period.status === 'published') {
        const record = await deps.snapshots.findEmployee(departmentId, periodId, viewer.id);
        if (!record) throw new ResultsNotFoundError();
        return toPublishedResult(periodId, record);
      }
      const reviewStatus = await deps.ownStatus.statusOf(departmentId, periodId, viewer.id);
      if (reviewStatus === null) throw new ResultsNotFoundError();
      return { published: false, reviewStatus };
    });
  };
}
