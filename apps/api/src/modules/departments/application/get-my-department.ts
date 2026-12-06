import type { DomainError } from '../../../shared/errors/index.js';
import { err, ok, type Result } from '../../../shared/result/index.js';
import type { Viewer } from '../../../platform/extensions/index.js';
import { DepartmentNotFoundError } from '../domain/errors.js';
import type { Department } from '../domain/department.js';
import type { DepartmentRepository } from './ports.js';

// `departmentsMe` — `self`: the viewer reads only their own department. An
// administrator outside any department has none: the same 404 as a missing one.
export function makeGetMyDepartment(deps: { departments: DepartmentRepository }) {
  return async (viewer: Viewer): Promise<Result<Department, DomainError>> => {
    if (viewer.departmentId === null) return err(new DepartmentNotFoundError());
    const department = await deps.departments.find(viewer.departmentId);
    return department ? ok(department) : err(new DepartmentNotFoundError());
  };
}
