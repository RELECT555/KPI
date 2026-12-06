import { ValidationError } from '../../../shared/errors/index.js';
import type { DepartmentId, JobTitleId } from '../../../shared/ids/index.js';
import { err, ok, type Result } from '../../../shared/result/index.js';
import type { Role, User } from './user.js';

// Rules of an account that are one table CHECK in the database
// (`users_shape_check`, 02-data-model §3) and a rule of the administrator's
// screens. They are checked here, first, so that the violation is a 422 with the
// field and the rule, not a 500 from the constraint.

export const DISPLAY_NAME_MAX = 200;

/** What defines who a person is in the system. */
export interface AccountShape {
  role: Role;
  isAdmin: boolean;
  /** `null` only for an administrator outside any department. */
  departmentId: DepartmentId | null;
  /** Required for an employee, `null` for a manager and for an administrator outside a department. */
  jobTitleId: JobTitleId | null;
}

const invalid = (field: string, rule: string) =>
  new ValidationError(`Invalid ${field}: ${rule}`, { field, rule }, 'validation.invalid');

/** Trimmed, 1–200 characters. */
export function validateDisplayName(raw: string): Result<string, ValidationError> {
  const name = raw.trim();
  return name.length === 0 || name.length > DISPLAY_NAME_MAX ? err(invalid('displayName', 'length')) : ok(name);
}

/** One of the three shapes the table accepts; the first broken rule is the answer. */
export function checkShape(shape: AccountShape): Result<AccountShape, ValidationError> {
  if (shape.departmentId === null) {
    if (!shape.isAdmin) return err(invalid('departmentId', 'required_unless_admin'));
    // Formally `employee`: the column is NOT NULL, the person is no one's employee.
    if (shape.role === 'manager') return err(invalid('role', 'manager_needs_department'));
    if (shape.jobTitleId !== null) return err(invalid('jobTitleId', 'no_job_title_without_department'));
    return ok(shape);
  }
  if (shape.role === 'employee' && shape.jobTitleId === null) return err(invalid('jobTitleId', 'required_for_employee'));
  if (shape.role === 'manager' && shape.jobTitleId !== null) return err(invalid('jobTitleId', 'not_for_manager'));
  return ok(shape);
}

export interface AccountPatch {
  displayName?: string;
  role?: Role;
  isAdmin?: boolean;
  departmentId?: DepartmentId | null;
  jobTitleId?: JobTitleId | null;
  deactivated?: boolean;
}

export interface AccountChange extends AccountShape {
  displayName: string;
  deactivated: boolean;
}

/**
 * The account after a patch, or the rule it breaks. Beyond the shape:
 *  - a person who has a department is never moved to another one or out of it
 *    (transfer between departments is not supported, Q-K6); only an administrator
 *    without a department can be given one;
 *  - the job title of an existing employee changes through `usersJobTitleSet`,
 *    never here: that is where the reset of scores is confirmed (INV-8).
 */
export function applyPatch(before: User, patch: AccountPatch): Result<AccountChange, ValidationError> {
  const departmentId = patch.departmentId === undefined ? before.departmentId : patch.departmentId;
  if (before.departmentId !== null && departmentId !== before.departmentId) {
    return err(invalid('departmentId', 'transfer_not_supported'));
  }
  const role = patch.role ?? before.role;
  // A manager has no job title: becoming one clears it, unless the caller insists on one.
  const inherited = role === 'manager' ? null : before.jobTitleId;
  const jobTitleId = patch.jobTitleId === undefined ? inherited : patch.jobTitleId;
  if (before.jobTitleId !== null && jobTitleId !== null && jobTitleId !== before.jobTitleId) {
    return err(invalid('jobTitleId', 'use_job_title_set'));
  }
  const shape = checkShape({ role, isAdmin: patch.isAdmin ?? before.isAdmin, departmentId, jobTitleId });
  if (!shape.ok) return shape;
  return ok({
    ...shape.value,
    displayName: patch.displayName ?? before.displayName,
    deactivated: patch.deactivated ?? before.deactivatedAt !== null,
  });
}

/** Which fields a change really touches, as `{ field: [before, after] }` for the history (never a secret). */
export function accountDelta(before: User, after: AccountChange): Record<string, [unknown, unknown]> {
  const pairs: Array<[string, unknown, unknown]> = [
    ['displayName', before.displayName, after.displayName],
    ['role', before.role, after.role],
    ['isAdmin', before.isAdmin, after.isAdmin],
    ['departmentId', before.departmentId, after.departmentId],
    ['jobTitleId', before.jobTitleId, after.jobTitleId],
    ['deactivated', before.deactivatedAt !== null, after.deactivated],
  ];
  return Object.fromEntries(pairs.filter(([, a, b]) => a !== b).map(([key, a, b]) => [key, [a, b]]));
}

/** Removing the administrator right, or switching an administrator off: the last active one must stay. */
export function dropsAdministrator(before: User, after: AccountChange): boolean {
  const wasActiveAdmin = before.isAdmin && before.deactivatedAt === null;
  return wasActiveAdmin && (!after.isAdmin || after.deactivated);
}
