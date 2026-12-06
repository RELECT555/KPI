import { ConflictError, NotFoundError, ValidationError } from '../../../shared/errors/index.js';

export class UserNotFoundError extends NotFoundError {
  constructor() {
    super('User not found', {}, 'user.not_found');
  }
}

export class UserEmailTakenError extends ConflictError {
  constructor() {
    super('A user with this email already exists', {}, 'user.email_taken');
  }
}

export class UserVersionConflictError extends ConflictError {
  constructor(currentVersion: number) {
    super('The user was changed meanwhile', { currentVersion }, 'user.version_conflict');
  }
}

/** Second active manager in a department; the only way to replace one is to switch the first off. */
export class UserManagerExistsError extends ConflictError {
  constructor() {
    super('The department already has an active manager', {}, 'user.manager_exists');
  }
}

export class UserLastAdminError extends ConflictError {
  constructor() {
    super('The last active administrator cannot lose the right or be deactivated', {}, 'user.last_admin');
  }
}

/** Job title changes are for employees; managers and administrators outside a department have none. */
export class UserNotEmployeeError extends ValidationError {
  constructor() {
    super('The user is not an employee', {}, 'user.not_employee');
  }
}

/** INV-8: the change resets scores; nothing is written until the manager confirms. */
export class UserResetConfirmationRequiredError extends ConflictError {
  constructor(affected: { employees: number; reviews: number; items: number }) {
    super('The change resets scores; confirm it with confirmReset', { affected }, 'user.reset_confirmation_required');
  }
}

/** The job title is not one of the department (a foreign one is as unknown as a missing one, INV-1). */
export class JobTitleUnknownError extends NotFoundError {
  constructor() {
    super('Job title not found', {}, 'job_title.not_found');
  }
}

/** The department named by an administrator does not exist. */
export class DepartmentUnknownError extends NotFoundError {
  constructor() {
    super('Department not found', {}, 'department.not_found');
  }
}

/**
 * The person of the Azure directory is unknown, already linked, or has the
 * e-mail of an existing user: all three look the same from outside (INV-1).
 */
export class AzurePersonNotFoundError extends NotFoundError {
  constructor() {
    super('Azure person not found', {}, 'azure_person.not_found');
  }
}

/** Only a person who has not signed in yet and nothing refers to may be removed from the team. */
export class TeamMemberInUseError extends ConflictError {
  constructor() {
    super('The team member has a password or is referenced elsewhere', {}, 'team_member.in_use');
  }
}
