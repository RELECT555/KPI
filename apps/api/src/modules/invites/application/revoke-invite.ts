import type { Clock } from '../../../platform/clock/index.js';
import { ActionForbiddenError, type PermissionChecker, type Viewer } from '../../../platform/extensions/index.js';
import type { TxRunner } from '../../../platform/unit-of-work/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import { asResult, err, type Result } from '../../../shared/result/index.js';
import type { ChangeRecorder } from '../../activity/ports/index.js';
import { InviteInvalidError } from '../domain/errors.js';
import { isPending } from '../domain/invite.js';
import { INVITE_MANAGE } from './extensions/actions.js';
import type { InviteRepository } from './ports.js';

export interface RevokeInviteDeps {
  invites: InviteRepository;
  checker: PermissionChecker;
  recorder: ChangeRecorder;
  runInTx: TxRunner;
  clock: Clock;
}

// `invitesRevoke` — `invite.manage`. The link stops working and its sealed copy is
// wiped; the person stays pending and can be invited again. An invitation of another
// department is as missing as an unknown, spent or revoked one (INV-1); an
// administrator outside any department addresses it by id alone (04-contracts §7).
export function makeRevokeInvite(deps: RevokeInviteDeps) {
  return async (viewer: Viewer, id: string): Promise<Result<void, DomainError>> => {
    if (!(await deps.checker.can(viewer, INVITE_MANAGE))) return err(new ActionForbiddenError(INVITE_MANAGE));
    return asResult(() =>
      deps.runInTx(async (tx) => {
        const invites = deps.invites.withTx(tx);
        const invite = await invites.lockById(id);
        const now = deps.clock.now();
        const reachable = invite !== null && (viewer.departmentId === null || invite.departmentId === viewer.departmentId);
        if (!invite || !reachable || !isPending(invite, now)) throw new InviteInvalidError();
        await invites.markRevoked(invite.id, now);
        await deps.recorder.recordInTx(tx, {
          departmentId: invite.departmentId,
          recordType: 'invite',
          recordId: invite.id,
          recordVersion: null,
          actorId: viewer.id,
          origin: 'user',
          kind: 'updated',
          delta: { status: ['pending', 'revoked'] },
        });
      }),
    );
  };
}
