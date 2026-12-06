import { ActionForbiddenError, type PermissionChecker, type Viewer } from '../../../platform/extensions/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import { err, ok, type Result } from '../../../shared/result/index.js';
import { USER_MANAGE } from '../ports/index.js';
import type { Department } from '../domain/department.js';
import type { DepartmentRepository } from './ports.js';

// `departmentsList` — `user.manage`: an INV-1 exception (04-contracts §7), the
// administrator sees every department.
export function makeListDepartments(deps: { departments: DepartmentRepository; checker: PermissionChecker }) {
  return async (viewer: Viewer): Promise<Result<Department[], DomainError>> => {
    if (!(await deps.checker.can(viewer, USER_MANAGE))) return err(new ActionForbiddenError(USER_MANAGE));
    return ok(await deps.departments.listAll());
  };
}
