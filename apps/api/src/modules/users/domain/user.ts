import type { DepartmentId, JobTitleId, UserId } from '../../../shared/ids/index.js';

export type Role = 'employee' | 'manager';

export interface User {
  readonly id: UserId;
  readonly email: string;
  readonly displayName: string;
  readonly role: Role;
  readonly isAdmin: boolean;
  readonly departmentId: DepartmentId | null;
  readonly jobTitleId: JobTitleId | null;
  readonly authProvider: string;
  /** A pending user (added, password not set yet) has none. */
  readonly hasPassword: boolean;
  readonly sessionEpoch: number;
  readonly deactivatedAt: Date | null;
  readonly version: number;
}

export const isActive = (user: User): boolean => user.deactivatedAt === null;

/** Emails compare case-insensitively everywhere; the unique index is on lower(email). */
export const normalizeEmail = (email: string): string => email.trim().toLowerCase();

export type AccountStatus = 'active' | 'pending' | 'deactivated';

/** Deactivated wins over pending: a person who was switched off is not "waiting for a first sign-in". */
export const accountStatus = (user: User): AccountStatus =>
  user.deactivatedAt !== null ? 'deactivated' : user.hasPassword ? 'active' : 'pending';

/**
 * Someone who is assessed: an employee of a department. The administrator outside
 * any department formally stores the role `employee` too, but is no one's employee.
 * The only place that reads the role of the SUBJECT of an operation; rights are
 * `PermissionChecker`'s business, not this.
 */
export const isEmployee = (user: User): boolean => user.role === 'employee' && user.departmentId !== null;
