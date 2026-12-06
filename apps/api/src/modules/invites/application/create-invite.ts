import type { SecretBox } from '../../../platform/auth/secret-box.js';
import type { Clock } from '../../../platform/clock/index.js';
import { ActionForbiddenError, type PermissionChecker, type Viewer } from '../../../platform/extensions/index.js';
import type { IdempotencyStore } from '../../../platform/idempotency/index.js';
import { runIdempotent, type IdempotencyInput } from '../../../platform/idempotency/run-idempotent.js';
import type { TxRunner } from '../../../platform/unit-of-work/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import type { UserId } from '../../../shared/ids/index.js';
import { asResult, err, type Result } from '../../../shared/result/index.js';
import type { ChangeRecorder } from '../../activity/ports/index.js';
import type { InviteeAccounts } from '../../users/ports/index.js';
import { InviteeNotFoundError, InviteInvalidError, InviteUserActiveError } from '../domain/errors.js';
import { INVITE_TTL_MS, type Invite } from '../domain/invite.js';
import { INVITE_MANAGE } from './extensions/actions.js';
import { hashInviteToken, newInviteToken } from './invite-token.js';
import type { InviteRepository } from './ports.js';

export interface CreateInviteDeps {
  invites: InviteRepository;
  accounts: InviteeAccounts;
  tokenBox: SecretBox;
  checker: PermissionChecker;
  recorder: ChangeRecorder;
  idempotency: IdempotencyStore;
  runInTx: TxRunner;
  clock: Clock;
}

const OPERATION = 'invitesCreate';

// `invitesCreate` — `invite.manage`, idempotent (INV-6). A link for a person who was
// added without a password: the earlier pending links of that person are revoked in
// the same transaction, so one link works at a time. A person of another department,
// an unknown id and an administrator (only `invite-admin` invites those) are the same
// `user.not_found` (INV-1); an administrator outside any department reaches anyone
// by id (04-contracts §7). The token leaves only in this answer; the database keeps
// its hash and a copy sealed with the app secret. A replay re-opens that copy — the
// idempotency row never holds the token.
export function makeCreateInvite(deps: CreateInviteDeps) {
  return async (
    viewer: Viewer,
    input: { userId: UserId },
    idem: IdempotencyInput,
  ): Promise<Result<{ invite: Invite; token: string }, DomainError>> => {
    if (!(await deps.checker.can(viewer, INVITE_MANAGE))) return err(new ActionForbiddenError(INVITE_MANAGE));

    return asResult(() =>
      deps.runInTx((tx) => {
        const invites = deps.invites.withTx(tx);
        return runIdempotent(
          deps.idempotency.withTx(tx),
          { userId: viewer.id, operation: OPERATION, ...idem },
          {
            replay: async (reference) => {
              const id = (reference as { inviteId?: unknown } | null)?.inviteId;
              const invite = typeof id === 'string' ? await invites.lockById(id) : null;
              const token = invite?.tokenSealed ? deps.tokenBox.open(invite.tokenSealed) : null;
              if (!invite || token === null) throw new InviteInvalidError();
              return { invite, token };
            },
            effect: async () => {
              const person = await deps.accounts.find(input.userId);
              const reachable = person !== null && (viewer.departmentId === null || person.departmentId === viewer.departmentId);
              if (!person || !reachable || person.isAdmin) throw new InviteeNotFoundError();
              if (!person.active || person.hasPassword) throw new InviteUserActiveError();

              const token = newInviteToken();
              const now = deps.clock.now();
              await invites.revokePendingOfUser(person.id, now);
              const invite = await invites.insert({
                tokenHash: hashInviteToken(token),
                tokenSealed: deps.tokenBox.seal(token),
                userId: person.id,
                departmentId: person.departmentId,
                grantsAdmin: false,
                createdBy: viewer.id,
                createdAt: now,
                expiresAt: new Date(now.getTime() + INVITE_TTL_MS),
              });
              await deps.recorder.recordInTx(tx, {
                departmentId: invite.departmentId,
                recordType: 'invite',
                recordId: invite.id,
                recordVersion: null,
                actorId: viewer.id,
                origin: 'user',
                kind: 'created',
                delta: { userId: [null, person.id], expiresAt: [null, invite.expiresAt.toISOString()] },
              });
              return { value: { invite, token }, reference: { inviteId: invite.id } };
            },
          },
        );
      }),
    );
  };
}
