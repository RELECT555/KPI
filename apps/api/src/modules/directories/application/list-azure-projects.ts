import {
  ActionForbiddenError,
  scopeDepartment,
  type PermissionChecker,
  type Viewer,
} from '../../../platform/extensions/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import type { DepartmentId } from '../../../shared/ids/index.js';
import { err, ok, type Result } from '../../../shared/result/index.js';
import type { AzureProjectDto } from '../domain/azure-project.js';
import { DIRECTORY_MANAGE } from './extensions/actions.js';
import type { AzureProjectsRepository } from './ports.js';

// `azureProjectsList` — `directory.manage`: the picker of "which project to attach".
// The cache is shared by the whole organization; only `attached` depends on the department.
export function makeListAzureProjects(deps: { azureProjects: AzureProjectsRepository; checker: PermissionChecker }) {
  return async (viewer: Viewer, query: { departmentId?: DepartmentId }): Promise<Result<AzureProjectDto[], DomainError>> => {
    if (!(await deps.checker.can(viewer, DIRECTORY_MANAGE))) return err(new ActionForbiddenError(DIRECTORY_MANAGE));
    return ok(await deps.azureProjects.listActive(scopeDepartment(viewer, query.departmentId)));
  };
}
