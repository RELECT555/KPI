import type { DepartmentId, UserId } from '../../../shared/ids/index.js';

// Pure rules of invitations (docs/backend/02-data-model.md §3). No I/O.

export const INVITE_TTL_MS = 7 * 24 * 3600 * 1000;

export interface Invite {
  readonly id: string;
  /** The invited, still pending, account. */
  readonly userId: UserId;
  /** A copy of the invitee's department (no foreign key); `null` for an administrator outside any. */
  readonly departmentId: DepartmentId | null;
  readonly tokenSealed: string | null;
  readonly grantsAdmin: boolean;
  readonly createdBy: UserId | null;
  readonly createdAt: Date;
  readonly expiresAt: Date;
  readonly usedAt: Date | null;
  readonly revokedAt: Date | null;
}

export const isPending = (invite: Invite, now: Date): boolean =>
  invite.usedAt === null && invite.revokedAt === null && invite.expiresAt > now;
