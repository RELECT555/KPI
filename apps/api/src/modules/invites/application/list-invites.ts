import type { SecretBox } from '../../../platform/auth/secret-box.js';
import type { Clock } from '../../../platform/clock/index.js';
import { ActionForbiddenError, scopeDepartment, type PermissionChecker, type Viewer } from '../../../platform/extensions/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import type { DepartmentId, UserId } from '../../../shared/ids/index.js';
import { err, ok, type Result } from '../../../shared/result/index.js';
import type { InviteeAccounts } from '../../users/ports/index.js';
import { InviteDepartmentRequiredError } from '../domain/errors.js';
import type { Invite } from '../domain/invite.js';
import { INVITE_MANAGE } from './extensions/actions.js';
import type { InviteRepository } from './ports.js';

export interface ListInvitesDeps {
  invites: InviteRepository;
  accounts: InviteeAccounts;
  tokenBox: SecretBox;
  checker: PermissionChecker;
  clock: Clock;
}

export interface PendingInvite {
  invite: Invite;
  invitee: { email: string; displayName: string };
  createdByName: string | null;
  /** To copy the link again; `null` for an administrator's and for a copy that no longer opens. */
  token: string | null;
}

const LIMIT = 200;

// An administrator's link is never shown again: `invite.manage` would otherwise hand
// out a way to become an administrator. A copy sealed under a changed secret does not
// open: the link is re-issued, the list does not fail.
const shownToken = (box: SecretBox, invite: Invite): string | null =>
  invite.grantsAdmin || invite.tokenSealed === null ? null : box.open(invite.tokenSealed);

// `invitesList` — `invite.manage`: the pending links of ONE department (INV-1), to
// copy again or revoke. The viewer's own; an administrator names one with
// `?departmentId` (04-contracts §7), without it there is nothing to list from.
export function makeListInvites(deps: ListInvitesDeps) {
  return async (viewer: Viewer, q: { departmentId?: DepartmentId }): Promise<Result<PendingInvite[], DomainError>> => {
    if (!(await deps.checker.can(viewer, INVITE_MANAGE))) return err(new ActionForbiddenError(INVITE_MANAGE));
    const departmentId = scopeDepartment(viewer, q.departmentId);
    if (departmentId === null) return err(new InviteDepartmentRequiredError());
    const pending = await deps.invites.listPending({ now: deps.clock.now(), limit: LIMIT, departmentId });
    const ids = new Set<UserId>();
    for (const i of pending) {
      ids.add(i.userId);
      if (i.createdBy !== null) ids.add(i.createdBy);
    }
    const people = new Map((await deps.accounts.findMany([...ids])).map((p) => [p.id, p]));
    return ok(
      pending.flatMap((invite) => {
        const invitee = people.get(invite.userId);
        // The invitee's row goes with the invitation (cascade): a miss is a race, not an item.
        if (!invitee) return [];
        return [
          {
            invite,
            invitee: { email: invitee.email, displayName: invitee.displayName },
            createdByName: invite.createdBy === null ? null : (people.get(invite.createdBy)?.displayName ?? null),
            token: shownToken(deps.tokenBox, invite),
          },
        ];
      }),
    );
  };
}
