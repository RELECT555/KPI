import { ActionForbiddenError, type PermissionChecker, type Viewer } from '../../../platform/extensions/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import { err, ok, type Result } from '../../../shared/result/index.js';
import type { Period } from '../domain/period.js';
import { PERIOD_READ } from './extensions/actions.js';
import type { PeriodRepository } from './ports.js';

// `periodsList` — `period.read`. The viewer's department only, newest first.
// Content of a department is never opened to an administrator outside one: no
// department, no periods (04-contracts §7).
export function makeListPeriods(deps: { periods: PeriodRepository; checker: PermissionChecker }) {
  return async (viewer: Viewer): Promise<Result<Period[], DomainError>> => {
    if (!(await deps.checker.can(viewer, PERIOD_READ))) return err(new ActionForbiddenError(PERIOD_READ));
    return ok(viewer.departmentId === null ? [] : await deps.periods.listInDepartment(viewer.departmentId));
  };
}
