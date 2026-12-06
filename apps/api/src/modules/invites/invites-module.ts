import type { SessionTokens } from '../../platform/auth/index.js';
import type { SecretBox } from '../../platform/auth/secret-box.js';
import type { Clock } from '../../platform/clock/index.js';
import type { PermissionChecker } from '../../platform/extensions/index.js';
import type { IdempotencyStore } from '../../platform/idempotency/index.js';
import type { TxRunner } from '../../platform/unit-of-work/index.js';
import type { ChangeRecorder } from '../activity/ports/index.js';
import type { InviteeAccounts } from '../users/ports/index.js';
import { makeAcceptInvite } from './application/accept-invite.js';
import { makeCheckInvite } from './application/check-invite.js';
import { makeCreateInvite } from './application/create-invite.js';
import { makeListInvites } from './application/list-invites.js';
import type { InviteRepository } from './application/ports.js';
import { makeRevokeInvite } from './application/revoke-invite.js';

// Composition surface of `invites`: one-time links that let a person added without
// a password choose one and sign in.
export { DrizzleInviteRepository } from './adapters/outbound/drizzle-invite-repository.js';
export { registerInviteRoutes } from './adapters/inbound/routes.js';
export { hashInviteToken, newInviteToken } from './application/invite-token.js';
export { makeIssueAdminInvite } from './application/issue-admin-invite.js';

export function buildInvitesModule(deps: {
  invites: InviteRepository;
  accounts: InviteeAccounts;
  /** Seals the copy of a token that is shown again; the key comes from the app secret. */
  tokenBox: SecretBox;
  hashPassword: (plain: string) => Promise<string>;
  sessions: Pick<SessionTokens, 'issue'>;
  checker: PermissionChecker;
  recorder: ChangeRecorder;
  idempotency: IdempotencyStore;
  runInTx: TxRunner;
  clock: Clock;
}) {
  return {
    listInvites: makeListInvites(deps),
    createInvite: makeCreateInvite(deps),
    revokeInvite: makeRevokeInvite(deps),
    checkInvite: makeCheckInvite(deps),
    acceptInvite: makeAcceptInvite(deps),
  };
}
