import {
  ActionForbiddenError,
  scopeDepartment,
  type PermissionChecker,
  type Viewer,
} from '../../../platform/extensions/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import type { DepartmentId } from '../../../shared/ids/index.js';
import { err, ok, type Result } from '../../../shared/result/index.js';
import { UnknownDepartmentError } from '../domain/errors.js';
import type { WeightScale } from '../domain/weight-scale.js';
import { DIRECTORY_READ } from './extensions/actions.js';
import type { WeightScaleRepository } from './ports.js';

// `weightScaleGet` — `directory.read`. No department or no scale: the same 404.
export function makeGetWeightScale(deps: { weightScales: WeightScaleRepository; checker: PermissionChecker }) {
  return async (viewer: Viewer, query: { departmentId?: DepartmentId }): Promise<Result<WeightScale, DomainError>> => {
    if (!(await deps.checker.can(viewer, DIRECTORY_READ))) return err(new ActionForbiddenError(DIRECTORY_READ));
    const departmentId = scopeDepartment(viewer, query.departmentId);
    const scale = departmentId === null ? null : await deps.weightScales.findInDepartment(departmentId);
    return scale ? ok(scale) : err(new UnknownDepartmentError());
  };
}
