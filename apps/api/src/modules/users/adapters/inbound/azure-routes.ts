import type { FastifyInstance, onRequestAsyncHookHandler, preHandlerAsyncHookHandler } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { ResolveViewer } from '../../../../platform/auth/viewer.js';
import { unwrap } from '../../../../platform/http/route-kit.js';
import type { makeListAzurePeople } from '../../application/list-azure-people.js';
import type { makeSyncAzurePeople } from '../../application/sync-azure-people.js';
import { azurePeoplePageSchema, azurePeopleQuerySchema, azurePeopleSyncBodySchema, azurePeopleSyncResultSchema } from './users.schemas.js';

export interface AzureRouteDeps {
  authenticate: onRequestAsyncHookHandler;
  /** Per-user throttle of the sync: every call reads the whole directory over the network. */
  limitSync: preHandlerAsyncHookHandler;
  resolveViewer: ResolveViewer;
  listAzurePeople: ReturnType<typeof makeListAzurePeople>;
  syncAzurePeople: ReturnType<typeof makeSyncAzurePeople>;
}

export function registerAzureRoutes(app: FastifyInstance, deps: AzureRouteDeps): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();
  const auth = { onRequest: [deps.authenticate] };

  typed.get(
    '/azure/people',
    {
      schema: { operationId: 'azurePeopleList', tags: ['users'], querystring: azurePeopleQuerySchema, response: { 200: azurePeoplePageSchema } },
      ...auth,
    },
    async (req) => unwrap(await deps.listAzurePeople(await deps.resolveViewer(req), { search: req.query.q, limit: req.query.limit, cursor: req.query.cursor })),
  );

  typed.post(
    '/azure/people/sync',
    {
      schema: {
        operationId: 'azurePeopleSync',
        tags: ['users'],
        // No Idempotency-Key: a sync is repeatable by nature, and the body holds a secret that must not be hashed into a store.
        body: azurePeopleSyncBodySchema,
        response: { 200: azurePeopleSyncResultSchema },
      },
      ...auth,
      preHandler: [deps.limitSync],
    },
    async (req) => unwrap(await deps.syncAzurePeople(await deps.resolveViewer(req), { organization: req.body.organization, pat: req.body.pat })),
  );
}
