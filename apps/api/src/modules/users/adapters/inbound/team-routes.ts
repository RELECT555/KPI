import type { FastifyInstance, onRequestAsyncHookHandler } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { ResolveViewer } from '../../../../platform/auth/viewer.js';
import { idempotencyHeadersSchema, idParamSchema, unwrap } from '../../../../platform/http/route-kit.js';
import { hashRequest } from '../../../../platform/idempotency/index.js';
import { brand, type UserId } from '../../../../shared/ids/index.js';
import type { makeAddTeamMember } from '../../application/add-team-member.js';
import type { makeRemoveTeamMember } from '../../application/remove-team-member.js';
import { toDto } from './account-routes.js';
import { userSchema } from './account.schemas.js';
import { teamMemberAddBodySchema } from './users.schemas.js';

export interface TeamRouteDeps {
  authenticate: onRequestAsyncHookHandler;
  resolveViewer: ResolveViewer;
  addTeamMember: ReturnType<typeof makeAddTeamMember>;
  removeTeamMember: ReturnType<typeof makeRemoveTeamMember>;
}

export function registerTeamRoutes(app: FastifyInstance, deps: TeamRouteDeps): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();
  // onRequest: an anonymous caller is turned away before the body is parsed (401, never 422).
  const auth = { onRequest: [deps.authenticate] };

  typed.post(
    '/team/members',
    {
      schema: {
        operationId: 'teamMemberAdd',
        tags: ['users'],
        headers: idempotencyHeadersSchema,
        body: teamMemberAddBodySchema,
        response: { 201: userSchema },
      },
      ...auth,
    },
    async (req, reply) => {
      const user = unwrap(
        await deps.addTeamMember(await deps.resolveViewer(req), req.body, {
          key: req.headers['idempotency-key'],
          requestHash: hashRequest(req.body),
        }),
      );
      return reply.status(201).send(toDto(user));
    },
  );

  typed.delete(
    '/team/members/:id',
    {
      schema: {
        operationId: 'teamMemberRemove',
        tags: ['users'],
        params: idParamSchema,
        response: { 204: z.null().describe('Removed') },
      },
      ...auth,
    },
    async (req, reply) => {
      unwrap(await deps.removeTeamMember(await deps.resolveViewer(req), brand<UserId>(req.params.id)));
      return reply.status(204).send(null);
    },
  );
}
