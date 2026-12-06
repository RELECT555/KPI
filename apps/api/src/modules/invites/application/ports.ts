import type { TxScoped } from '../../../platform/unit-of-work/index.js';
import type { DepartmentId, UserId } from '../../../shared/ids/index.js';
import type { Invite } from '../domain/invite.js';

export interface NewInvite {
  tokenHash: string;
  /** `null` for an administrator's invitation: such a link cannot be shown again. */
  tokenSealed: string | null;
  userId: UserId;
  departmentId: DepartmentId | null;
  grantsAdmin: boolean;
  createdBy: UserId | null;
  createdAt: Date;
  expiresAt: Date;
}

export interface InviteRepository extends TxScoped<InviteRepository> {
  insert(invite: NewInvite): Promise<Invite>;
  findByTokenHash(tokenHash: string): Promise<Invite | null>;
  /** Row lock until the transaction ends: of two acceptances one wins. */
  lockByTokenHash(tokenHash: string): Promise<Invite | null>;
  lockById(id: string): Promise<Invite | null>;
  /** Not used, not revoked, not expired; newest first. `departmentId: null` matches nothing (a viewer outside any department); an administrator passes the chosen department. Invitations with `department_id = null` (administrator invitees) are never listed. */
  listPending(q: { now: Date; limit: number; departmentId: DepartmentId | null }): Promise<Invite[]>;
  /** A re-issue replaces the earlier pending links of the person. */
  revokePendingOfUser(userId: UserId, at: Date): Promise<void>;
  markUsed(id: string, at: Date): Promise<void>;
  markRevoked(id: string, at: Date): Promise<void>;
}
