import { ConflictError, NotFoundError, ValidationError } from '../../../shared/errors/index.js';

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

/** The invitee is not in the viewer's department, is unknown, or is an administrator (only `invite-admin` invites those): one answer (INV-1). */
export class InviteeNotFoundError extends NotFoundError {
  constructor() {
    super('User not found', {}, 'user.not_found');
  }
}

/** An administrator outside any department must say whose invitations to list. */
export class InviteDepartmentRequiredError extends ValidationError {
  constructor() {
    super('departmentId is required', { field: 'departmentId' }, 'validation.invalid');
  }
}

/** `invite-admin` found an account with this e-mail that is not an administrator: promoting it silently is not its job. */
export class InviteeNotAdminError extends ConflictError {
  constructor() {
    super('The account with this e-mail is not an administrator', {}, 'invite.user_not_admin');
  }
}
