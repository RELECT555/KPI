import {
  ActionForbiddenError,
  scopeDepartment,
  type PermissionChecker,
  type Viewer,
} from '../../../platform/extensions/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import type { DepartmentId } from '../../../shared/ids/index.js';
import { err, ok, type Result } from '../../../shared/result/index.js';
import type { Weight } from '../domain/weight.js';
import { DIRECTORY_READ } from './extensions/actions.js';
import type { WeightRepository } from './ports.js';

// `weightsList` — `directory.read`. The viewer's department; an administrator may name another with
// `?departmentId=` (04-contracts §7). With none: empty.
export function makeListWeights(deps: { weights: WeightRepository; checker: PermissionChecker }) {
  return async (viewer: Viewer, query: { departmentId?: DepartmentId }): Promise<Result<Weight[], DomainError>> => {
    if (!(await deps.checker.can(viewer, DIRECTORY_READ))) return err(new ActionForbiddenError(DIRECTORY_READ));
    const departmentId = scopeDepartment(viewer, query.departmentId);
    return ok(departmentId === null ? [] : await deps.weights.listInDepartment(departmentId));
  };
}
