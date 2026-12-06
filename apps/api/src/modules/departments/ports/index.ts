import type { DepartmentId } from '../../../shared/ids/index.js';

// Public surface of `departments` for modules that list it in `deps`.

export interface DepartmentDto {
  id: DepartmentId;
  name: string;
}

/** Does this department exist? Narrow on purpose: `directories` and `users` need nothing else. */
export interface ReadDepartment {
  find(id: DepartmentId): Promise<DepartmentDto | null>;
}

/**
 * The key of the administrator action over accounts and departments. Declared
 * by `departments`, checked here and by `users` (which depends on this module).
 */
export const USER_MANAGE = 'user.manage';
