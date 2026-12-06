import type { CurrentPeriod, CurrentPeriodReader } from '../../../platform/extensions/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import type { UserId } from '../../../shared/ids/index.js';
import { err, ok, type Result } from '../../../shared/result/index.js';
import type { ReadDepartment } from '../../departments/ports/index.js';
import type { ReadJobTitles } from '../../directories/ports/index.js';
import { UserNotFoundError } from '../domain/errors.js';
import type { User } from '../domain/user.js';
import type { UserRepository } from './ports.js';

export interface Me {
  user: User;
  department: { id: string; name: string } | null;
  jobTitle: { id: string; name: string } | null;
  currentPeriod: CurrentPeriod | null;
}

export interface GetMeDeps {
  users: UserRepository;
  departments: ReadDepartment;
  jobTitles: ReadJobTitles;
  /** `periods` registers itself here (phase 5); until then there is no period to show. */
  currentPeriod?: CurrentPeriodReader;
}

// `usersMe` — `self`: the viewer reads only their own row.
export function makeGetMe(deps: GetMeDeps) {
  return async (viewer: UserId): Promise<Result<Me, DomainError>> => {
    const user = await deps.users.findById(viewer);
    if (!user) return err(new UserNotFoundError());
    const departmentId = user.departmentId;
    const department = departmentId ? await deps.departments.find(departmentId) : null;
    const jobTitle = departmentId && user.jobTitleId ? await deps.jobTitles.find(departmentId, user.jobTitleId) : null;
    const currentPeriod = departmentId && deps.currentPeriod ? await deps.currentPeriod.forDepartment(departmentId) : null;
    return ok({
      user,
      department: department && { id: department.id, name: department.name },
      jobTitle: jobTitle && { id: jobTitle.id, name: jobTitle.name },
      currentPeriod,
    });
  };
}
