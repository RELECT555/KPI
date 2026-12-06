import type { ActionDeclaration } from '../../platform/extensions/index.js';
import type { ReadViewerAccount } from '../users/ports/index.js';
import { buildActionRegistry, type ActionRegistry } from './application/action-registry.js';
import { makeGetMyAccess } from './application/get-my-access.js';
import { makePermissionChecker } from './application/permission-checker.js';

export { registerAccessRoutes } from './adapters/inbound/routes.js';
export { buildActionRegistry, type ActionRegistry };

export function buildAccessModule(deps: { accounts: ReadViewerAccount; declarations: readonly ActionDeclaration[] }) {
  const registry = buildActionRegistry(deps.declarations);
  const shared = { accounts: deps.accounts, registry };
  return {
    registry,
    /** Handed to every use-case by the composition root: the graph has no edge to `access`. */
    checker: makePermissionChecker(shared),
    getMyAccess: makeGetMyAccess(shared),
  };
}
