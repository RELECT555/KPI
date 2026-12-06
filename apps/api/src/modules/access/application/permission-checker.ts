import type { PermissionChecker } from '../../../platform/extensions/index.js';
import type { UserId } from '../../../shared/ids/index.js';
import type { ReadViewerAccount } from '../../users/ports/index.js';
import { effectiveActions } from '../domain/access.js';
import type { ActionRegistry } from './action-registry.js';

export interface AccessDeps {
  accounts: ReadViewerAccount;
  registry: ActionRegistry;
}

/** The actions of a user right now, or `null` for an unknown or deactivated one. */
export async function actionsOf(deps: AccessDeps, userId: UserId): Promise<string[] | null> {
  const account = await deps.accounts.find(userId);
  if (!account || account.deactivated) return null;
  return effectiveActions({ role: account.role, isAdmin: account.isAdmin, hasDepartment: account.departmentId !== null }, deps.registry);
}

// The one implementation of `PermissionChecker`. Computed from the CURRENT row on
// every call, nothing cached (05-access §1); the `Viewer` passed in is only a key.
export function makePermissionChecker(deps: AccessDeps): PermissionChecker {
  return {
    async can(viewer, action) {
      if (!deps.registry.has(action)) return false;
      return ((await actionsOf(deps, viewer.id)) ?? []).includes(action);
    },
  };
}
