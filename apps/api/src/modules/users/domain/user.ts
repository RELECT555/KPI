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
