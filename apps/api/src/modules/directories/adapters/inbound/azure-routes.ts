import type { FastifyInstance, onRequestAsyncHookHandler } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { ResolveViewer } from '../../../../platform/auth/viewer.js';
import { departmentQuerySchema, idempotencyHeadersSchema, idParamSchema, unwrap } from '../../../../platform/http/route-kit.js';
import { hashRequest } from '../../../../platform/idempotency/index.js';
import { brand, type DepartmentId, type ProjectId } from '../../../../shared/ids/index.js';
import type { makeAttachProjects } from '../../application/attach-projects.js';
import type { makeDetachProject } from '../../application/detach-project.js';
import type { makeListAzureProjects } from '../../application/list-azure-projects.js';
import type { makeSyncAzureProjects } from '../../application/sync-azure-projects.js';
import {
  attachProjectsBodySchema,
  azureProjectListSchema,
  azureProjectsSyncResultSchema,
  projectListSchema,
} from './directories.schemas.js';

export interface AzureProjectRouteDeps {
  authenticate: onRequestAsyncHookHandler;
  resolveViewer: ResolveViewer;
  listAzureProjects: ReturnType<typeof makeListAzureProjects>;
  syncAzureProjects: ReturnType<typeof makeSyncAzureProjects>;
  attachProjects: ReturnType<typeof makeAttachProjects>;
  detachProject: ReturnType<typeof makeDetachProject>;
}

const asDepartment = (id: string | undefined) => (id === undefined ? undefined : brand<DepartmentId>(id));

export function registerAzureProjectRoutes(app: FastifyInstance, deps: AzureProjectRouteDeps): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();
  const auth = { onRequest: [deps.authenticate] };

  typed.get(
    '/azure/projects',
    {
      schema: {
        operationId: 'azureProjectsList',
        tags: ['directories'],
        querystring: departmentQuerySchema,
        response: { 200: azureProjectListSchema },
      },
      ...auth,
    },
    async (req) =>
      unwrap(await deps.listAzureProjects(await deps.resolveViewer(req), { departmentId: asDepartment(req.query.departmentId) })),
  );

  typed.post(
    '/azure/projects/sync',
    {
      schema: {
        operationId: 'azureProjectsSync',
        tags: ['directories'],
        headers: idempotencyHeadersSchema,
        response: { 200: azureProjectsSyncResultSchema },
      },
      ...auth,
    },
    async (req) => unwrap(await deps.syncAzureProjects(await deps.resolveViewer(req))),
  );

  typed.post(
    '/projects/attach',
    {
      schema: {
        operationId: 'projectsAttach',
        tags: ['directories'],
        headers: idempotencyHeadersSchema,
        body: attachProjectsBodySchema,
        response: { 200: projectListSchema },
      },
      ...auth,
    },
    async (req) =>
      unwrap(
        await deps.attachProjects(
          await deps.resolveViewer(req),
          { azureProjectIds: req.body.azureProjectIds, departmentId: asDepartment(req.body.departmentId) },
          { key: req.headers['idempotency-key'], requestHash: hashRequest(req.body) },
        ),
      ),
  );

  typed.delete(
    '/projects/:id',
    {
      schema: {
        operationId: 'projectsDetach',
        tags: ['directories'],
        params: idParamSchema,
        response: { 204: z.null().describe('Detached') },
      },
      ...auth,
    },
    async (req, reply) => {
      unwrap(await deps.detachProject(await deps.resolveViewer(req), brand<ProjectId>(req.params.id)));
      return reply.status(204).send(null);
    },
  );
}
