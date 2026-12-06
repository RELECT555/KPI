import type { FastifyRequest, onRequestAsyncHookHandler } from 'fastify';
import { ForbiddenError } from '../../shared/errors/index.js';
import { unauthorized } from '../http/transport-error.js';
import type { AuthIdentityPort, SessionViewer } from './ports.js';
import type { SessionTokens } from './session-token.js';

declare module 'fastify' {
  interface FastifyRequest {
    /** Set by the auth hook; `null` on deliberately public routes. */
    viewer: SessionViewer | null;
  }
}

export const DEACTIVATED_CODE = 'auth.account_disabled';

/**
 * The hinge between authentication and everything else: a bearer token becomes
 * a branded `UserId` on the request. Downstream code never learns which
 * provider the user signed in with.
 *
 * Every route carries this hook as `onRequest` — before the body is parsed —
 * unless it is deliberately public, and a public route says so in a comment.
 */
export function makeAuthenticate(deps: {
  tokens: SessionTokens;
  identity: AuthIdentityPort;
}): onRequestAsyncHookHandler {
  return async (req) => {
    const header = req.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!token) throw unauthorized();

    const claims = await deps.tokens.verify(token);
    if (!claims) throw unauthorized();

    const user = await deps.identity.findSessionUser(claims.userId);
    // Unknown user or a stale epoch ("sign out everywhere"): not a session.
    if (!user || user.sessionEpoch !== claims.epoch) throw unauthorized();
    if (user.deactivated) {
      throw new ForbiddenError('Account is deactivated', {}, DEACTIVATED_CODE);
    }

    req.viewer = { id: user.id, sessionEpoch: claims.epoch, sessionExpiresAt: claims.expiresAt };
  };
}

/** For handlers behind the auth hook. */
export function requireViewer(req: FastifyRequest): SessionViewer {
  if (!req.viewer) throw unauthorized();
  return req.viewer;
}
