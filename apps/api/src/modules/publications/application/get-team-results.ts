import { ActionForbiddenError, type PermissionChecker, type Viewer } from '../../../platform/extensions/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import type { PeriodId } from '../../../shared/ids/index.js';
import { asResult, err, type Result } from '../../../shared/result/index.js';
import { PublicationPeriodNotFoundError } from '../domain/errors.js';
import type { TeamResultDto } from './dto.js';
import { RESULTS_READ_DEPARTMENT } from './extensions/actions.js';
import { loadTeamResults, type TeamResultsDeps } from './team-results.js';

export interface GetTeamResultsDeps extends TeamResultsDeps {
  checker: PermissionChecker;
}

// `resultsTeam` — `results.read.department`. An active quarter: the percent by the
// manager's scores worked out now (nothing stored); a published one: the snapshot.
export function makeGetTeamResults(deps: GetTeamResultsDeps) {
  return async (viewer: Viewer, periodId: PeriodId): Promise<Result<TeamResultDto, DomainError>> => {
    if (!(await deps.checker.can(viewer, RESULTS_READ_DEPARTMENT))) return err(new ActionForbiddenError(RESULTS_READ_DEPARTMENT));
    const departmentId = viewer.departmentId;
    if (departmentId === null) return err(new PublicationPeriodNotFoundError());
    return asResult(async () => (await loadTeamResults(deps, departmentId, periodId)).result);
  };
}
