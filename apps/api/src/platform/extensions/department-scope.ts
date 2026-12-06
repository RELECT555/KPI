import type { DepartmentId } from '../../shared/ids/index.js';
import type { Viewer } from './permission-checker.js';

/**
 * Which department a request works in. The viewer's own — except the
 * administrator routes that take an explicit `departmentId` (04-contracts §7):
 * for anyone else the parameter is IGNORED, so a chosen id grants nothing
 * (05-access §1). `null` = an administrator outside any department who named none.
 */
export function scopeDepartment(viewer: Viewer, requested: DepartmentId | undefined): DepartmentId | null {
  return viewer.isAdmin && requested ? requested : viewer.departmentId;
}
