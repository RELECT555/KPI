import { ActionForbiddenError, type PermissionChecker, type Viewer } from '../../../platform/extensions/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import { err, ok, type Result } from '../../../shared/result/index.js';
import type { Role } from '../domain/user.js';
import { RESULTS_READ_DEPARTMENT } from './extensions/actions.js';
import type { AccountRepository, RosterEntry } from './ports.js';

// `usersList` — `results.read.department`: the people of the viewer's department
// only (INV-1), the department taken from the viewer and never from the request.
// A viewer without a department (an administrator) reaches no one's content.
export function makeListUsers(deps: { accounts: AccountRepository; checker: PermissionChecker }) {
  return async (viewer: Viewer, filter: { role?: Role }): Promise<Result<RosterEntry[], DomainError>> => {
    if (!(await deps.checker.can(viewer, RESULTS_READ_DEPARTMENT))) return err(new ActionForbiddenError(RESULTS_READ_DEPARTMENT));
    if (viewer.departmentId === null) return err(new ActionForbiddenError(RESULTS_READ_DEPARTMENT));
    return ok(await deps.accounts.listInDepartment(viewer.departmentId, filter));
  };
}
