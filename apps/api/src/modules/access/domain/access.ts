import { ADMIN_ACTIONS, ROLE_ACTIONS, type Role } from './role-actions.js';

// Pure rules of access (docs/backend/05-access.md §4). No I/O.

export interface AccessSubject {
  role: Role;
  isAdmin: boolean;
  /** `null` = an administrator outside any department. */
  hasDepartment: boolean;
}

/**
 * The actions of one person, from a fresh row:
 *  - the role's actions — but only inside a department: an administrator outside
 *    one has no department actions, and no department content is opened to him;
 *  - plus the administrator's actions when `is_admin` (they add up, never subtract);
 *  - cut down to what some module DECLARED: an unknown action is a refusal.
 */
export function effectiveActions(subject: AccessSubject, declared: { has(action: string): boolean }): string[] {
  const own = subject.hasDepartment ? ROLE_ACTIONS[subject.role] : [];
  const admin = subject.isAdmin ? ADMIN_ACTIONS : [];
  return [...new Set([...own, ...admin])].filter((action) => declared.has(action)).sort();
}
