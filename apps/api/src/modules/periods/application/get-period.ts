import { ActionForbiddenError, type PermissionChecker, type Viewer } from '../../../platform/extensions/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import type { PeriodId } from '../../../shared/ids/index.js';
import { err, ok, type Result } from '../../../shared/result/index.js';
import { PeriodNotFoundError } from '../domain/errors.js';
import type { Period } from '../domain/period.js';
import { PERIOD_READ } from './extensions/actions.js';
import type { PeriodRepository } from './ports.js';

// `periodsGet` — `period.read`. A foreign quarter and an unknown one are the same 404 (INV-1).
export function makeGetPeriod(deps: { periods: PeriodRepository; checker: PermissionChecker }) {
  return async (viewer: Viewer, id: PeriodId): Promise<Result<Period, DomainError>> => {
    if (!(await deps.checker.can(viewer, PERIOD_READ))) return err(new ActionForbiddenError(PERIOD_READ));
    if (viewer.departmentId === null) return err(new PeriodNotFoundError());
    const period = await deps.periods.findInDepartment(viewer.departmentId, id);
    return period ? ok(period) : err(new PeriodNotFoundError());
  };
}
