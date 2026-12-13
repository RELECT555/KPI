import type { FastifyInstance, onRequestAsyncHookHandler } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { ResolveViewer } from '../../../../platform/auth/viewer.js';
import {
  departmentQuerySchema,
  idempotencyHeadersSchema,
  idParamSchema,
  unwrap,
} from '../../../../platform/http/route-kit.js';
import { hashRequest } from '../../../../platform/idempotency/index.js';
import { brand, type DepartmentId, type JobTitleId, type WeightId } from '../../../../shared/ids/index.js';
import type { makeCreateJobTitle } from '../../application/create-job-title.js';
import type { makeCreateWeight } from '../../application/create-weight.js';
import type { makeDeleteJobTitle } from '../../application/delete-job-title.js';
import type { makeDeleteWeight } from '../../application/delete-weight.js';
import type { makeListJobTitles } from '../../application/list-job-titles.js';
import type { makeListProjects } from '../../application/list-projects.js';
import type { makeListWeights } from '../../application/list-weights.js';
import type { makeUpdateJobTitle } from '../../application/update-job-title.js';
import type { makeUpdateWeight } from '../../application/update-weight.js';
import type { JobTitle } from '../../domain/job-title.js';
import type { Weight } from '../../domain/weight.js';
import {
  createJobTitleBodySchema,
  createWeightBodySchema,
  deleteJobTitleQuerySchema,
  deleteWeightQuerySchema,
  jobTitleListSchema,
  jobTitleSchema,
  projectListSchema,
  updateJobTitleBodySchema,
  updateWeightBodySchema,
  weightListSchema,
  weightSchema,
} from './directories.schemas.js';

export interface DirectoryRouteDeps {
  authenticate: onRequestAsyncHookHandler;
  resolveViewer: ResolveViewer;
  listJobTitles: ReturnType<typeof makeListJobTitles>;
  createJobTitle: ReturnType<typeof makeCreateJobTitle>;
  updateJobTitle: ReturnType<typeof makeUpdateJobTitle>;
  deleteJobTitle: ReturnType<typeof makeDeleteJobTitle>;
  listProjects: ReturnType<typeof makeListProjects>;
  listWeights: ReturnType<typeof makeListWeights>;
  createWeight: ReturnType<typeof makeCreateWeight>;
  updateWeight: ReturnType<typeof makeUpdateWeight>;
  deleteWeight: ReturnType<typeof makeDeleteWeight>;
}

const jobTitleDto = (j: JobTitle) => ({ id: j.id, departmentId: j.departmentId, name: j.name, version: j.version });
const weightDto = (w: Weight) => ({ id: w.id, departmentId: w.departmentId, name: w.name, percent: w.percent, version: w.version });
const asDepartment = (id: string | undefined) => (id === undefined ? undefined : brand<DepartmentId>(id));

export function registerDirectoryRoutes(app: FastifyInstance, deps: DirectoryRouteDeps): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();
  // onRequest, not preHandler: an anonymous caller is turned away before its
  // body is parsed (401, never a 422 that describes the schema).
  const auth = { onRequest: [deps.authenticate] };

  typed.get(
    '/job-titles',
    {
      schema: {
        operationId: 'jobTitlesList',
        tags: ['directories'],
        querystring: departmentQuerySchema,
        response: { 200: jobTitleListSchema },
      },
      ...auth,
    },
    async (req) =>
      unwrap(await deps.listJobTitles(await deps.resolveViewer(req), { departmentId: asDepartment(req.query.departmentId) })).map(
        jobTitleDto,
      ),
  );

  typed.post(
    '/job-titles',
    {
      schema: {
        operationId: 'jobTitlesCreate',
        tags: ['directories'],
        headers: idempotencyHeadersSchema,
        body: createJobTitleBodySchema,
        response: { 201: jobTitleSchema },
      },
      ...auth,
    },
    async (req, reply) => {
      const created = unwrap(
        await deps.createJobTitle(
          await deps.resolveViewer(req),
          { name: req.body.name, departmentId: asDepartment(req.body.departmentId) },
          { key: req.headers['idempotency-key'], requestHash: hashRequest(req.body) },
        ),
      );
      return reply.status(201).send(jobTitleDto(created));
    },
  );

  typed.patch(
    '/job-titles/:id',
    {
      schema: {
        operationId: 'jobTitlesUpdate',
        tags: ['directories'],
        params: idParamSchema,
        body: updateJobTitleBodySchema,
        response: { 200: jobTitleSchema },
      },
      ...auth,
    },
    async (req) =>
      jobTitleDto(unwrap(await deps.updateJobTitle(await deps.resolveViewer(req), brand<JobTitleId>(req.params.id), req.body))),
  );

  typed.delete(
    '/job-titles/:id',
    {
      schema: {
        operationId: 'jobTitlesDelete',
        tags: ['directories'],
        params: idParamSchema,
        querystring: deleteJobTitleQuerySchema,
        response: { 204: z.null().describe('Deleted') },
      },
      ...auth,
    },
    async (req, reply) => {
      unwrap(await deps.deleteJobTitle(await deps.resolveViewer(req), brand<JobTitleId>(req.params.id), req.query.version));
      return reply.status(204).send(null);
    },
  );

  typed.get(
    '/projects',
    {
      schema: {
        operationId: 'projectsList',
        tags: ['directories'],
        querystring: departmentQuerySchema,
        response: { 200: projectListSchema },
      },
      ...auth,
    },
    async (req) =>
      unwrap(await deps.listProjects(await deps.resolveViewer(req), { departmentId: asDepartment(req.query.departmentId) })),
  );

  typed.get(
    '/weights',
    {
      schema: {
        operationId: 'weightsList',
        tags: ['directories'],
        querystring: departmentQuerySchema,
        response: { 200: weightListSchema },
      },
      ...auth,
    },
    async (req) =>
      unwrap(await deps.listWeights(await deps.resolveViewer(req), { departmentId: asDepartment(req.query.departmentId) })).map(weightDto),
  );

  typed.post(
    '/weights',
    {
      schema: {
        operationId: 'weightsCreate',
        tags: ['directories'],
        headers: idempotencyHeadersSchema,
        body: createWeightBodySchema,
        response: { 201: weightSchema },
      },
      ...auth,
    },
    async (req, reply) => {
      const created = unwrap(
        await deps.createWeight(
          await deps.resolveViewer(req),
          { name: req.body.name, percent: req.body.percent, departmentId: asDepartment(req.body.departmentId) },
          { key: req.headers['idempotency-key'], requestHash: hashRequest(req.body) },
        ),
      );
      return reply.status(201).send(weightDto(created));
    },
  );

  typed.patch(
    '/weights/:id',
    {
      schema: {
        operationId: 'weightsUpdate',
        tags: ['directories'],
        params: idParamSchema,
        body: updateWeightBodySchema,
        response: { 200: weightSchema },
      },
      ...auth,
    },
    async (req) =>
      weightDto(unwrap(await deps.updateWeight(await deps.resolveViewer(req), brand<WeightId>(req.params.id), req.body))),
  );

  typed.delete(
    '/weights/:id',
    {
      schema: {
        operationId: 'weightsDelete',
        tags: ['directories'],
        params: idParamSchema,
        querystring: deleteWeightQuerySchema,
        response: { 204: z.null().describe('Deleted') },
      },
      ...auth,
    },
    async (req, reply) => {
      unwrap(await deps.deleteWeight(await deps.resolveViewer(req), brand<WeightId>(req.params.id), req.query.version));
      return reply.status(204).send(null);
    },
  );
}
