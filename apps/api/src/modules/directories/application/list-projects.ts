import {
  ActionForbiddenError,
  scopeDepartment,
  type PermissionChecker,
  type Viewer,
} from '../../../platform/extensions/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import type { DepartmentId } from '../../../shared/ids/index.js';
import { err, ok, type Result } from '../../../shared/result/index.js';
import type { Project } from '../domain/project.js';
import { DIRECTORY_READ } from './extensions/actions.js';
import type { ProjectRepository } from './ports.js';

// `projectsList` — `directory.read`, read-only. Same department rule as the job titles.
export function makeListProjects(deps: { projects: Pick<ProjectRepository, 'listInDepartment'>; checker: PermissionChecker }) {
  return async (viewer: Viewer, query: { departmentId?: DepartmentId }): Promise<Result<Project[], DomainError>> => {
    if (!(await deps.checker.can(viewer, DIRECTORY_READ))) return err(new ActionForbiddenError(DIRECTORY_READ));
    const departmentId = scopeDepartment(viewer, query.departmentId);
    return ok(departmentId === null ? [] : await deps.projects.listInDepartment(departmentId));
  };
}
