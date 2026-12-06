import type { FastifyInstance, onRequestAsyncHookHandler, preHandlerAsyncHookHandler } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { ResolveViewer } from '../../../../platform/auth/viewer.js';
import { departmentQuerySchema, idempotencyHeadersSchema, idParamSchema, unwrap } from '../../../../platform/http/route-kit.js';
import { hashRequest } from '../../../../platform/idempotency/index.js';
import { brand, type DepartmentId, type UserId } from '../../../../shared/ids/index.js';
import type { makeAcceptInvite } from '../../application/accept-invite.js';
import type { makeCheckInvite } from '../../application/check-invite.js';
import type { makeCreateInvite } from '../../application/create-invite.js';
import type { makeListInvites, PendingInvite } from '../../application/list-invites.js';
import type { makeRevokeInvite } from '../../application/revoke-invite.js';
import {
  acceptInviteBodySchema,
  checkInviteBodySchema,
  createdInviteSchema,
  createInviteBodySchema,
  inviteInfoSchema,
  inviteSessionSchema,
  pendingInviteListSchema,
} from './invites.schemas.js';

export interface InviteRouteDeps {
  authenticate: onRequestAsyncHookHandler;
  resolveViewer: ResolveViewer;
  /** Per address: the public routes are where a token would be guessed. */
  limitInvite: preHandlerAsyncHookHandler;
  listInvites: ReturnType<typeof makeListInvites>;
  createInvite: ReturnType<typeof makeCreateInvite>;
  revokeInvite: ReturnType<typeof makeRevokeInvite>;
  checkInvite: ReturnType<typeof makeCheckInvite>;
  acceptInvite: ReturnType<typeof makeAcceptInvite>;
}

const toDto = ({ invite, invitee, createdByName, token }: PendingInvite) => ({
  id: invite.id,
  userId: invite.userId,
  email: invitee.email,
  displayName: invitee.displayName,
  createdByName,
  createdAt: invite.createdAt.toISOString(),
  expiresAt: invite.expiresAt.toISOString(),
  token,
});

function registerManagementRoutes(app: FastifyInstance, deps: InviteRouteDeps): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();
  // onRequest: an anonymous caller is turned away before the body is parsed (401, never 422).
  const auth = { onRequest: [deps.authenticate] };

  typed.get(
    '/invites',
    {
      schema: {
        operationId: 'invitesList',
        tags: ['invites'],
        querystring: departmentQuerySchema,
        response: { 200: pendingInviteListSchema },
      },
      ...auth,
    },
    async (req) => {
      const departmentId = req.query.departmentId === undefined ? undefined : brand<DepartmentId>(req.query.departmentId);
      return unwrap(await deps.listInvites(await deps.resolveViewer(req), { departmentId })).map(toDto);
    },
  );

  typed.post(
    '/invites',
    {
      schema: {
        operationId: 'invitesCreate',
        tags: ['invites'],
        headers: idempotencyHeadersSchema,
        body: createInviteBodySchema,
        response: { 201: createdInviteSchema },
      },
      ...auth,
    },
    async (req, reply) => {
      const { invite, token } = unwrap(
        await deps.createInvite(
          await deps.resolveViewer(req),
          { userId: brand<UserId>(req.body.userId) },
          { key: req.headers['idempotency-key'], requestHash: hashRequest(req.body) },
        ),
      );
      return reply.status(201).send({ id: invite.id, token, expiresAt: invite.expiresAt.toISOString() });
    },
  );

  typed.delete(
    '/invites/:id',
    {
      schema: {
        operationId: 'invitesRevoke',
        tags: ['invites'],
        params: idParamSchema,
        response: { 204: z.null().describe('Revoked') },
      },
      ...auth,
    },
    async (req, reply) => {
      unwrap(await deps.revokeInvite(await deps.resolveViewer(req), req.params.id));
      return reply.status(204).send(null);
    },
  );
}

// PUBLIC, both: the visitor has no password yet. The token travels in the body so
// that it reaches no access log; limited per address.
function registerVisitorRoutes(app: FastifyInstance, deps: InviteRouteDeps): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.post(
    '/auth/invite/check',
    {
      schema: {
        operationId: 'invitesCheck',
        tags: ['invites'],
        security: [],
        body: checkInviteBodySchema,
        response: { 200: inviteInfoSchema },
      },
      preHandler: [deps.limitInvite],
    },
    async (req) => {
      const info = unwrap(await deps.checkInvite(req.body.token));
      return { email: info.email, displayName: info.displayName, expiresAt: info.expiresAt.toISOString() };
    },
  );

  typed.post(
    '/auth/invite/accept',
    {
      schema: {
        operationId: 'invitesAccept',
        tags: ['invites'],
        security: [],
        body: acceptInviteBodySchema,
        response: { 200: inviteSessionSchema },
      },
      preHandler: [deps.limitInvite],
    },
    async (req) => {
      const session = unwrap(await deps.acceptInvite(req.body));
      return { token: session.token, expiresAt: session.expiresAt.toISOString() };
    },
  );
}

export function registerInviteRoutes(app: FastifyInstance, deps: InviteRouteDeps): void {
  registerManagementRoutes(app, deps);
  registerVisitorRoutes(app, deps);
}
