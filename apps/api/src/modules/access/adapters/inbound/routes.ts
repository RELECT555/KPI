import type { FastifyInstance, onRequestAsyncHookHandler } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { requireViewer } from '../../../../platform/auth/index.js';
import { unwrap } from '../../../../platform/http/route-kit.js';
import type { makeGetMyAccess } from '../../application/get-my-access.js';
import { myAccessSchema } from './access.schemas.js';

export interface AccessRouteDeps {
  authenticate: onRequestAsyncHookHandler;
  getMyAccess: ReturnType<typeof makeGetMyAccess>;
}

export function registerAccessRoutes(app: FastifyInstance, deps: AccessRouteDeps): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get(
    '/access/me',
    { schema: { operationId: 'accessMe', tags: ['access'], response: { 200: myAccessSchema } }, onRequest: [deps.authenticate] },
    async (req) => unwrap(await deps.getMyAccess(requireViewer(req).id)),
  );
}
