import type { DomainError } from '../../../shared/errors/index.js';
import { asResult, type Result } from '../../../shared/result/index.js';
import { findUsableInvite, type FindUsableInviteDeps } from './find-usable-invite.js';

export type CheckInviteDeps = FindUsableInviteDeps;

export interface InviteInfo {
  email: string;
  displayName: string;
  expiresAt: Date;
}

// `invitesCheck` — public: the token is the whole proof. The form shows whom the
// link is for before a password is chosen; an unusable link is `invite.invalid`.
export function makeCheckInvite(deps: CheckInviteDeps) {
  return (token: string): Promise<Result<InviteInfo, DomainError>> =>
    asResult(async () => {
      const { invite, invitee } = await findUsableInvite(deps, token);
      return { email: invitee.email, displayName: invitee.displayName, expiresAt: invite.expiresAt };
    });
}
