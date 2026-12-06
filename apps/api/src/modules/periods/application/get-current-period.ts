import { ActionForbiddenError, type PermissionChecker, type Viewer } from '../../../platform/extensions/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import { err, ok, type Result } from '../../../shared/result/index.js';
import { PeriodNotFoundError } from '../domain/errors.js';
import type { Period } from '../domain/period.js';
import { PERIOD_READ } from './extensions/actions.js';
import type { PeriodRepository } from './ports.js';

// `periodsCurrent` — `period.read`. The active quarter, else the latest published
// one; 404 `period.not_found` means "no quarters yet".
export function makeGetCurrentPeriod(deps: { periods: PeriodRepository; checker: PermissionChecker }) {
  return async (viewer: Viewer): Promise<Result<Period, DomainError>> => {
    if (!(await deps.checker.can(viewer, PERIOD_READ))) return err(new ActionForbiddenError(PERIOD_READ));
    if (viewer.departmentId === null) return err(new PeriodNotFoundError());
    const period = await deps.periods.currentInDepartment(viewer.departmentId);
    return period ? ok(period) : err(new PeriodNotFoundError());
  };
}
