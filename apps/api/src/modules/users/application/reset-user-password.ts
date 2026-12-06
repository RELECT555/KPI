import type { Clock } from '../../../platform/clock/index.js';
import { ActionForbiddenError, type PermissionChecker, type Viewer } from '../../../platform/extensions/index.js';
import type { IdempotencyStore } from '../../../platform/idempotency/index.js';
import { runIdempotent, type IdempotencyInput } from '../../../platform/idempotency/run-idempotent.js';
import type { TxRunner } from '../../../platform/unit-of-work/index.js';
import { ValidationError, type DomainError } from '../../../shared/errors/index.js';
import type { UserId } from '../../../shared/ids/index.js';
import { asResult, err, type Result } from '../../../shared/result/index.js';
import type { ChangeRecorder } from '../../activity/ports/index.js';
import { USER_MANAGE } from '../../departments/ports/index.js';
import { UserNotFoundError } from '../domain/errors.js';
import type { AccountRepository, PasswordIssuer } from './ports.js';

export interface ResetUserPasswordDeps {
  accounts: AccountRepository;
  passwords: PasswordIssuer;
  checker: PermissionChecker;
  recorder: ChangeRecorder;
  idempotency: IdempotencyStore;
  runInTx: TxRunner;
  clock: Clock;
}

export interface PasswordReset {
  /** In clear, for this response only; `null` on an idempotent replay (the first response was the only copy). */
  oneTimePassword: string | null;
}

const OPERATION = 'usersPasswordReset';

// `usersPasswordReset` — `user.manage`, idempotent. A new one-time password for a
// person who lost theirs; every session of theirs ends with it. The user is
// addressed by id alone: an INV-1 exception of the administrator (04-contracts §7).
export function makeResetUserPassword(deps: ResetUserPasswordDeps) {
  return async (viewer: Viewer, id: UserId, idem: IdempotencyInput): Promise<Result<PasswordReset, DomainError>> => {
    if (!(await deps.checker.can(viewer, USER_MANAGE))) return err(new ActionForbiddenError(USER_MANAGE));
    const password = await deps.passwords.issue();

    return asResult(() =>
      deps.runInTx((tx) => {
        const accounts = deps.accounts.withTx(tx);
        return runIdempotent<PasswordReset>(
          deps.idempotency.withTx(tx),
          { userId: viewer.id, operation: OPERATION, ...idem },
          {
            // The key stays with the user it reset; a replay says nothing new.
            replay: async () => ({ oneTimePassword: null }),
            effect: async () => {
              const before = await accounts.lockAnyDepartment(id);
              if (!before) throw new UserNotFoundError();
              // DEFERRED: Q-K7 — an Entra identity has no password to reset here.
              if (before.authProvider !== 'local') {
                throw new ValidationError('The account does not use a local password', { field: 'authProvider', rule: 'local_only' }, 'validation.invalid');
              }
              const after = await accounts.setPasswordHash(id, password.hash, deps.clock.now());
              if (!after) throw new UserNotFoundError();
              await deps.recorder.recordInTx(tx, {
                departmentId: after.departmentId,
                recordType: 'user',
                recordId: after.id,
                recordVersion: after.version,
                actorId: viewer.id,
                origin: 'user',
                kind: 'updated',
                // A fact, never the password or its hash.
                delta: { passwordReset: [false, true] },
              });
              return { value: { oneTimePassword: password.plain }, reference: { userId: id } };
            },
          },
        );
      }),
    );
  };
}
