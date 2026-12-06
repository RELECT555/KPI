import type { Clock } from '../../../platform/clock/index.js';
import { ActionForbiddenError, type PermissionChecker, type Viewer } from '../../../platform/extensions/index.js';
import type { TxRunner } from '../../../platform/unit-of-work/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import type { UserId } from '../../../shared/ids/index.js';
import { asResult, err, type Result } from '../../../shared/result/index.js';
import type { ChangeRecorder } from '../../activity/ports/index.js';
import { TeamMemberInUseError, UserNotFoundError } from '../domain/errors.js';
import { TEAM_MEMBER_REMOVE } from './extensions/actions.js';
import type { AccountRepository } from './ports.js';

export interface RemoveTeamMemberDeps {
  accounts: AccountRepository;
  checker: PermissionChecker;
  recorder: ChangeRecorder;
  runInTx: TxRunner;
  clock: Clock;
}

// `teamMemberRemove` — `team.member.remove`. Takes back a mistaken add: only a
// person who has not set a password and that nothing refers to can go. A member
// of another department is as missing as an unknown id (INV-1); an administrator
// outside any department addresses the row by id alone (04-contracts §7).
export function makeRemoveTeamMember(deps: RemoveTeamMemberDeps) {
  return async (viewer: Viewer, id: UserId): Promise<Result<void, DomainError>> => {
    if (!(await deps.checker.can(viewer, TEAM_MEMBER_REMOVE))) return err(new ActionForbiddenError(TEAM_MEMBER_REMOVE));
    return asResult(() =>
      deps.runInTx(async (tx) => {
        const accounts = deps.accounts.withTx(tx);
        const member =
          viewer.departmentId === null ? await accounts.lockAnyDepartment(id) : await accounts.lockInDepartment(viewer.departmentId, id);
        if (!member) throw new UserNotFoundError();
        if (member.hasPassword) throw new TeamMemberInUseError();
        if ((await accounts.deletePending(id)) === 'in_use') throw new TeamMemberInUseError();
        await deps.recorder.recordInTx(tx, {
          departmentId: member.departmentId,
          recordType: 'user',
          recordId: member.id,
          recordVersion: member.version,
          actorId: viewer.id,
          origin: 'user',
          kind: 'deleted',
          delta: { email: [member.email, null], displayName: [member.displayName, null] },
        });
      }),
    );
  };
}
