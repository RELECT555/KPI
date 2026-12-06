import type { FastifyInstance, onRequestAsyncHookHandler } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { ResolveViewer } from '../../../../platform/auth/viewer.js';
import { idempotencyHeadersSchema, idParamSchema, unwrap } from '../../../../platform/http/route-kit.js';
import { hashRequest } from '../../../../platform/idempotency/index.js';
import { brand, type CriterionId, type MetricId, type ProjectId } from '../../../../shared/ids/index.js';
import type { makeCreateCriterion } from '../../application/create-criterion.js';
import type { makeCreateMetric } from '../../application/create-metric.js';
import type { makeDeleteCriterion } from '../../application/delete-criterion.js';
import type { makeDeleteMetric } from '../../application/delete-metric.js';
import type { makeGetMetric } from '../../application/get-metric.js';
import type { makeGetMetricsSummary } from '../../application/get-metrics-summary.js';
import type { makeListAssignedMetrics } from '../../application/list-assigned-metrics.js';
import type { makeListMetrics } from '../../application/list-metrics.js';
import type { makeReorderCriteria } from '../../application/reorder-criteria.js';
import { toCriterionDto, toMetricDto } from '../../application/to-dto.js';
import type { makeUpdateCriterion } from '../../application/update-criterion.js';
import type { makeUpdateMetric } from '../../application/update-metric.js';
import {
  createCriterionBodySchema,
  createMetricBodySchema,
  criterionSchema,
  deleteQuerySchema,
  metricListSchema,
  metricSchema,
  metricsSummarySchema,
  reorderCriteriaBodySchema,
  updateCriterionBodySchema,
  updateMetricBodySchema,
} from './metrics.schemas.js';

export interface MetricRouteDeps {
  authenticate: onRequestAsyncHookHandler;
  resolveViewer: ResolveViewer;
  listMetrics: ReturnType<typeof makeListMetrics>;
  listAssignedMetrics: ReturnType<typeof makeListAssignedMetrics>;
  getMetricsSummary: ReturnType<typeof makeGetMetricsSummary>;
  getMetric: ReturnType<typeof makeGetMetric>;
  createMetric: ReturnType<typeof makeCreateMetric>;
  updateMetric: ReturnType<typeof makeUpdateMetric>;
  deleteMetric: ReturnType<typeof makeDeleteMetric>;
  createCriterion: ReturnType<typeof makeCreateCriterion>;
  updateCriterion: ReturnType<typeof makeUpdateCriterion>;
  deleteCriterion: ReturnType<typeof makeDeleteCriterion>;
  reorderCriteria: ReturnType<typeof makeReorderCriteria>;
}

const asMetric = (id: string) => brand<MetricId>(id);
const asCriterion = (id: string) => brand<CriterionId>(id);
const noContent = z.null().describe('Done');

export function registerMetricRoutes(app: FastifyInstance, deps: MetricRouteDeps): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();
  // onRequest, not preHandler: an anonymous caller is turned away before its
  // body is parsed (401, never a 422 that describes the schema).
  const auth = { onRequest: [deps.authenticate] };

  typed.get(
    '/metrics',
    { schema: { operationId: 'metricsList', tags: ['metrics'], response: { 200: metricListSchema } }, ...auth },
    async (req) => unwrap(await deps.listMetrics(await deps.resolveViewer(req))).map(toMetricDto),
  );

  // A static segment beats `/metrics/:id` in find-my-way.
  typed.get(
    '/metrics/assigned',
    { schema: { operationId: 'metricsAssigned', tags: ['metrics'], response: { 200: metricListSchema } }, ...auth },
    // Already DTOs: the port `ReadAssignedMetrics` returns them.
    async (req) => unwrap(await deps.listAssignedMetrics(await deps.resolveViewer(req))),
  );

  typed.get(
    '/metrics/summary',
    { schema: { operationId: 'metricsSummary', tags: ['metrics'], response: { 200: metricsSummarySchema } }, ...auth },
    async (req) => unwrap(await deps.getMetricsSummary(await deps.resolveViewer(req))),
  );

  typed.get(
    '/metrics/:id',
    { schema: { operationId: 'metricsGet', tags: ['metrics'], params: idParamSchema, response: { 200: metricSchema } }, ...auth },
    async (req) => toMetricDto(unwrap(await deps.getMetric(await deps.resolveViewer(req), asMetric(req.params.id)))),
  );

  typed.post(
    '/metrics',
    {
      schema: {
        operationId: 'metricsCreate',
        tags: ['metrics'],
        headers: idempotencyHeadersSchema,
        body: createMetricBodySchema,
        response: { 201: metricSchema },
      },
      ...auth,
    },
    async (req, reply) => {
      const created = unwrap(
        await deps.createMetric(await deps.resolveViewer(req), req.body, {
          key: req.headers['idempotency-key'],
          requestHash: hashRequest(req.body),
        }),
      );
      return reply.status(201).send(toMetricDto(created));
    },
  );

  typed.patch(
    '/metrics/:id',
    {
      schema: {
        operationId: 'metricsUpdate',
        tags: ['metrics'],
        params: idParamSchema,
        body: updateMetricBodySchema,
        response: { 200: metricSchema },
      },
      ...auth,
    },
    async (req) =>
      toMetricDto(unwrap(await deps.updateMetric(await deps.resolveViewer(req), asMetric(req.params.id), req.body))),
  );

  typed.delete(
    '/metrics/:id',
    {
      schema: {
        operationId: 'metricsDelete',
        tags: ['metrics'],
        params: idParamSchema,
        querystring: deleteQuerySchema,
        response: { 204: noContent },
      },
      ...auth,
    },
    async (req, reply) => {
      unwrap(
        await deps.deleteMetric(await deps.resolveViewer(req), asMetric(req.params.id), {
          version: req.query.version,
          confirmReset: req.query.confirmReset === 'true',
        }),
      );
      return reply.status(204).send(null);
    },
  );

  typed.post(
    '/metrics/:id/criteria',
    {
      schema: {
        operationId: 'criteriaCreate',
        tags: ['metrics'],
        params: idParamSchema,
        headers: idempotencyHeadersSchema,
        body: createCriterionBodySchema,
        response: { 201: criterionSchema },
      },
      ...auth,
    },
    async (req, reply) => {
      const body = req.body;
      const input =
        body.kind === 'fixed'
          ? { ...body, projectId: body.projectId === null ? null : brand<ProjectId>(body.projectId) }
          : body;
      const created = unwrap(
        await deps.createCriterion(await deps.resolveViewer(req), asMetric(req.params.id), input, {
          key: req.headers['idempotency-key'],
          requestHash: hashRequest(req.body),
        }),
      );
      return reply.status(201).send(toCriterionDto(created));
    },
  );

  typed.patch(
    '/criteria/:id',
    {
      schema: {
        operationId: 'criteriaUpdate',
        tags: ['metrics'],
        params: idParamSchema,
        body: updateCriterionBodySchema,
        response: { 200: criterionSchema },
      },
      ...auth,
    },
    async (req) => {
      const { projectId, ...rest } = req.body;
      const patch = projectId === undefined ? rest : { ...rest, projectId: projectId === null ? null : brand<ProjectId>(projectId) };
      return toCriterionDto(unwrap(await deps.updateCriterion(await deps.resolveViewer(req), asCriterion(req.params.id), patch)));
    },
  );

  typed.delete(
    '/criteria/:id',
    {
      schema: {
        operationId: 'criteriaDelete',
        tags: ['metrics'],
        params: idParamSchema,
        querystring: deleteQuerySchema,
        response: { 204: noContent },
      },
      ...auth,
    },
    async (req, reply) => {
      unwrap(
        await deps.deleteCriterion(await deps.resolveViewer(req), asCriterion(req.params.id), {
          version: req.query.version,
          confirmReset: req.query.confirmReset === 'true',
        }),
      );
      return reply.status(204).send(null);
    },
  );

  typed.post(
    '/metrics/:id/criteria/reorder',
    {
      schema: {
        operationId: 'criteriaReorder',
        tags: ['metrics'],
        params: idParamSchema,
        body: reorderCriteriaBodySchema,
        response: { 200: metricSchema },
      },
      ...auth,
    },
    async (req) =>
      toMetricDto(unwrap(await deps.reorderCriteria(await deps.resolveViewer(req), asMetric(req.params.id), req.body))),
  );
}
