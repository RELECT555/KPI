import type { Clock } from '../../../platform/clock/index.js';
import type { TxRunner } from '../../../platform/unit-of-work/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import { asResult, type Result } from '../../../shared/result/index.js';
import type { AdminProvisioning } from '../../users/ports/index.js';
import { InviteeNotAdminError, InviteUserActiveError } from '../domain/errors.js';
import { INVITE_TTL_MS } from '../domain/invite.js';
import { hashInviteToken, newInviteToken } from './invite-token.js';
import type { InviteRepository } from './ports.js';

export interface IssueAdminInviteDeps {
  invites: InviteRepository;
  admins: AdminProvisioning;
  runInTx: TxRunner;
  clock: Clock;
}

// `npm run invite-admin` (05-access §6): the first administrator, outside any
// department, without a password, and a link without an author that grants admin.
// Idempotent: while the account has no password a re-run revokes its pending links
// and issues a new one. The link is returned once; nothing sealed is stored. There
// is no audit row: `record_changes` needs an actor and this command has none.
export function makeIssueAdminInvite(deps: IssueAdminInviteDeps) {
  return async (input: { email: string; displayName: string }): Promise<Result<{ token: string; expiresAt: Date }, DomainError>> =>
    asResult(() =>
      deps.runInTx(async (tx) => {
        const account = await deps.admins.ensurePendingAdminInTx(tx, { email: input.email.trim().toLowerCase(), displayName: input.displayName });
        if (!account.isAdmin) throw new InviteeNotAdminError();
        if (account.hasPassword) throw new InviteUserActiveError();

        const invites = deps.invites.withTx(tx);
        const token = newInviteToken();
        const now = deps.clock.now();
        await invites.revokePendingOfUser(account.id, now);
        const invite = await invites.insert({
          tokenHash: hashInviteToken(token),
          tokenSealed: null,
          userId: account.id,
          departmentId: null,
          grantsAdmin: true,
          createdBy: null,
          createdAt: now,
          expiresAt: new Date(now.getTime() + INVITE_TTL_MS),
        });
        return { token, expiresAt: invite.expiresAt };
      }),
    );
}
