import type { AuthIdentityPort } from '../../../platform/auth/index.js';
import { isActive, normalizeEmail } from '../domain/user.js';
import type { ReadViewerAccount } from '../ports/index.js';
import type { UserRepository } from './ports.js';

/** `users` satisfies what platform/auth declared it needs (inverted shape). */
export function makeAuthIdentity(deps: { users: UserRepository }): AuthIdentityPort {
  return {
    async findLocalCredentials(email) {
      const found = await deps.users.findLocalCredentials(normalizeEmail(email));
      return found ? { userId: found.id, passwordHash: found.passwordHash } : null;
    },
    async findSessionUser(id) {
      const user = await deps.users.findById(id);
      return user ? { id: user.id, sessionEpoch: user.sessionEpoch, deactivated: !isActive(user) } : null;
    },
  };
}

export function makeReadViewerAccount(deps: { users: UserRepository }): ReadViewerAccount {
  return {
    async find(id) {
      const user = await deps.users.findById(id);
      if (!user) return null;
      return {
        id: user.id,
        role: user.role,
        isAdmin: user.isAdmin,
        departmentId: user.departmentId,
        deactivated: !isActive(user),
      };
    },
  };
}
