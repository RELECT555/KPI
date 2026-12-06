import type { FastifyRequest } from 'fastify';
import type { Viewer } from '../extensions/index.js';
import { brand, type DepartmentId } from '../../shared/ids/index.js';
import { unauthorized } from '../http/transport-error.js';
import { requireViewer } from './auth-hook.js';

/**
 * The `Viewer` a use-case needs (`{ id, departmentId, isAdmin }`, no role),
 * read FRESH on every request: nothing about a person's rights outlives it.
 * Declared here as a shape; the composition root satisfies it with the port of
 * the module that owns users.
 */
export interface ViewerAccountSource {
  find(id: string): Promise<{ departmentId: string | null; isAdmin: boolean; deactivated: boolean } | null>;
}

export type ResolveViewer = (req: FastifyRequest) => Promise<Viewer>;

export function makeResolveViewer(accounts: ViewerAccountSource): ResolveViewer {
  return async (req) => {
    const session = requireViewer(req);
    const account = await accounts.find(session.id);
    // The auth hook has just verified the user; a row gone in between is a session no more.
    if (!account || account.deactivated) throw unauthorized();
    return {
      id: session.id,
      departmentId: account.departmentId === null ? null : brand<DepartmentId>(account.departmentId),
      isAdmin: account.isAdmin,
    };
  };
}
