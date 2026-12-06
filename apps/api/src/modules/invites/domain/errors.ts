import { ConflictError, NotFoundError } from '../../../shared/errors/index.js';

/** Unknown, expired, used and revoked tokens are one answer: nothing tells them apart. */
export class InviteInvalidError extends NotFoundError {
  constructor() {
    super('The invitation is invalid or expired', {}, 'invite.invalid');
  }
}

/** The invitee is deactivated or already has a password: there is nobody to invite. */
export class InviteUserActiveError extends ConflictError {
  constructor() {
    super('The user already signed in or is deactivated', {}, 'invite.user_active');
  }
}
