import type { Clock } from '../../../platform/clock/index.js';
import type { PermissionChecker } from '../../../platform/extensions/index.js';
import type { UserId } from '../../../shared/ids/index.js';
import type { InviteeAccounts, InviteeDto } from '../../users/ports/index.js';
import { InviteInvalidError } from '../domain/errors.js';
import { isPending, type Invite } from '../domain/invite.js';
import { INVITE_MANAGE } from './extensions/actions.js';
import { hashInviteToken } from './invite-token.js';
import type { InviteRepository } from './ports.js';

export interface FindUsableInviteDeps {
  invites: InviteRepository;
  accounts: InviteeAccounts;
  checker: PermissionChecker;
  clock: Clock;
}

export interface UsableInvite {
  invite: Invite;
  invitee: InviteeDto;
}

/**
 * The one check behind `invitesCheck` and `invitesAccept`. A link works only while
 * it is pending, its invitee still waits for a password, and its author may STILL
 * invite into that department: rights are computed when the link is used, not when
 * it was made (05-access §7). Only `invite-admin` makes a link without an author,
 * and such a link always grants admin. Every refusal is the same `invite.invalid`,
 * thrown, so the caller's `asResult` turns it into the one answer.
 */
export async function findUsableInvite(deps: FindUsableInviteDeps, token: string): Promise<UsableInvite> {
  const invite = await deps.invites.findByTokenHash(hashInviteToken(token));
  if (!invite || !isPending(invite, deps.clock.now())) throw new InviteInvalidError();
  if (invite.createdBy === null) {
    if (!invite.grantsAdmin) throw new InviteInvalidError();
  } else if (!(await authorMayInvite(deps, invite, invite.createdBy))) {
    throw new InviteInvalidError();
  }
  const invitee = await deps.accounts.find(invite.userId);
  if (!invitee || !invitee.active || invitee.hasPassword) throw new InviteInvalidError();
  return { invite, invitee };
}

async function authorMayInvite(deps: FindUsableInviteDeps, invite: Invite, authorId: UserId): Promise<boolean> {
  const author = await deps.accounts.find(authorId);
  if (!author?.active) return false;
  const viewer = await deps.accounts.viewerOf(authorId);
  if (!viewer) return false;
  // Still reaches the invitee's department: a manager moved elsewhere no longer does (INV-1).
  if (viewer.departmentId !== null && viewer.departmentId !== invite.departmentId) return false;
  return deps.checker.can(viewer, INVITE_MANAGE);
}
