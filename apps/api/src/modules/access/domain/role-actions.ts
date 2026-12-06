// Role → actions: the matrix of docs/backend/05-access.md §4, as a constant
// (D-K3). Moving it into tables is `// DEFERRED:`; `PermissionChecker` does not
// change when that happens. A test compares this file with the table in the
// document, so the two cannot drift apart.

export type Role = 'employee' | 'manager';

export const EMPLOYEE_ACTIONS: readonly string[] = [
  'directory.read',
  'period.read',
  'review.self.write',
  'results.read.own',
];

export const MANAGER_ACTIONS: readonly string[] = [
  'directory.read',
  'directory.manage',
  'period.read',
  'metric.manage',
  'period.create',
  'period.publish',
  'review.score',
  'review.return',
  'user.job_title.change',
  'results.read.department',
  'results.export',
  'team.member.add',
  'team.member.remove',
  'invite.manage',
];

/** `is_admin` is a right ON TOP of the role; it never takes anything away. */
export const ADMIN_ACTIONS: readonly string[] = [
  'directory.read',
  'directory.manage',
  'user.manage',
  'team.member.add',
  'team.member.remove',
  'invite.manage',
];

export const ROLE_ACTIONS: Record<Role, readonly string[]> = {
  employee: EMPLOYEE_ACTIONS,
  manager: MANAGER_ACTIONS,
};
