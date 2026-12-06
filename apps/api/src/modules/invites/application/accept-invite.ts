import type { IssuedSession, SessionTokens } from '../../../platform/auth/index.js';
import type { TxRunner } from '../../../platform/unit-of-work/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import { asResult, type Result } from '../../../shared/result/index.js';
import type { ChangeRecorder } from '../../activity/ports/index.js';
import { InviteInvalidError } from '../domain/errors.js';
import { isPending } from '../domain/invite.js';
import { findUsableInvite, type FindUsableInviteDeps } from './find-usable-invite.js';
import { hashInviteToken } from './invite-token.js';

export interface AcceptInviteDeps extends FindUsableInviteDeps {
  hashPassword: (plain: string) => Promise<string>;
  sessions: Pick<SessionTokens, 'issue'>;
  recorder: ChangeRecorder;
  runInTx: TxRunner;
}

// `invitesAccept` — public. The invitee chooses a password and is signed in. The
// link is re-read under its row lock: of two acceptances one wins, the other finds
// it spent (`invite.invalid`). A password someone set meanwhile (`setPasswordInTx`
// answers `false`) is the same answer: the link has nothing left to do. The
// session epoch is the invitee's own; accepting does not change it.
export function makeAcceptInvite(deps: AcceptInviteDeps) {
  return (input: { token: string; password: string }): Promise<Result<IssuedSession, DomainError>> =>
    asResult(async () => {
      const { invitee } = await findUsableInvite(deps, input.token);
      // Outside the transaction: scrypt is slow on purpose.
      const passwordHash = await deps.hashPassword(input.password);
      await deps.runInTx(async (tx) => {
        const invites = deps.invites.withTx(tx);
        const invite = await invites.lockByTokenHash(hashInviteToken(input.token));
        const now = deps.clock.now();
        if (!invite || !isPending(invite, now) || invite.userId !== invitee.id) throw new InviteInvalidError();
        if (!(await deps.accounts.setPasswordInTx(tx, invite.userId, passwordHash))) throw new InviteInvalidError();
        await invites.markUsed(invite.id, now);
        await deps.recorder.recordInTx(tx, {
          departmentId: invite.departmentId,
          recordType: 'invite',
          recordId: invite.id,
          recordVersion: null,
          actorId: invitee.id,
          origin: 'user',
          kind: 'updated',
          delta: { status: ['pending', 'used'] },
        });
      });
      return deps.sessions.issue({ userId: invitee.id, epoch: invitee.sessionEpoch });
    });
}
