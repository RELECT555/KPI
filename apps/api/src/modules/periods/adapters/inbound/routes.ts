import { z } from 'zod';
import type { FastifyInstance, onRequestAsyncHookHandler } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { ResolveViewer } from '../../../../platform/auth/viewer.js';
import { idempotencyHeadersSchema, idParamSchema, unwrap } from '../../../../platform/http/route-kit.js';
import { hashRequest } from '../../../../platform/idempotency/index.js';
import { brand, type PeriodId } from '../../../../shared/ids/index.js';
import type { makeSyncPeriodTeam } from '../../application/sync-period-team.js';
import type { makeCreatePeriod } from '../../application/create-period.js';
import type { makeGetCurrentPeriod } from '../../application/get-current-period.js';
import type { makeGetPeriod } from '../../application/get-period.js';
import type { makeListPeriods } from '../../application/list-periods.js';
import type { makeGetMetricPlan, makeUpdateMetricPlan } from '../../application/metric-plan.js';
import type { Period } from '../../domain/period.js';
import { createPeriodBodySchema, metricPlanSchema, periodListSchema, periodSchema, updateMetricPlanSchema } from './periods.schemas.js';

export interface PeriodRouteDeps {
  authenticate: onRequestAsyncHookHandler;
  resolveViewer: ResolveViewer;
  listPeriods: ReturnType<typeof makeListPeriods>;
  getCurrentPeriod: ReturnType<typeof makeGetCurrentPeriod>;
  getPeriod: ReturnType<typeof makeGetPeriod>;
  createPeriod: ReturnType<typeof makeCreatePeriod>;
  syncPeriodTeam: ReturnType<typeof makeSyncPeriodTeam>;
  getMetricPlan: ReturnType<typeof makeGetMetricPlan>;
  updateMetricPlan: ReturnType<typeof makeUpdateMetricPlan>;
}

const periodDto = (p: Period) => ({
  id: p.id,
  departmentId: p.departmentId,
  year: p.year,
  quarter: p.quarter,
  title: p.title,
  startsOn: p.startsOn,
  endsOn: p.endsOn,
  deadlineOn: p.deadlineOn,
  status: p.status,
  publishedAt: p.publishedAt === null ? null : p.publishedAt.toISOString(),
  version: p.version,
});

export function registerPeriodRoutes(app: FastifyInstance, deps: PeriodRouteDeps): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();
  // onRequest, not preHandler: an anonymous caller is turned away before its
  // body is parsed (401, never a 422 that describes the schema).
  const auth = { onRequest: [deps.authenticate] };

  typed.get(
    '/periods',
    { schema: { operationId: 'periodsList', tags: ['periods'], response: { 200: periodListSchema } }, ...auth },
    async (req) => unwrap(await deps.listPeriods(await deps.resolveViewer(req))).map(periodDto),
  );

  // Registered before `/periods/:id`; the static segment wins in find-my-way anyway.
  typed.get(
    '/periods/current',
    { schema: { operationId: 'periodsCurrent', tags: ['periods'], response: { 200: periodSchema } }, ...auth },
    async (req) => periodDto(unwrap(await deps.getCurrentPeriod(await deps.resolveViewer(req)))),
  );

  typed.get(
    '/periods/:id',
    {
      schema: { operationId: 'periodsGet', tags: ['periods'], params: idParamSchema, response: { 200: periodSchema } },
      ...auth,
    },
    async (req) => periodDto(unwrap(await deps.getPeriod(await deps.resolveViewer(req), brand<PeriodId>(req.params.id)))),
  );

  typed.post(
    '/periods/:id/team/sync',
    { schema: { operationId: 'periodsSyncTeam', tags: ['periods'], params: idParamSchema, response: { 200: z.object({ added: z.number().int() }) } }, ...auth },
    async (req) => unwrap(await deps.syncPeriodTeam(await deps.resolveViewer(req), brand<PeriodId>(req.params.id))),
  );

  typed.get(
    '/periods/:id/metrics',
    { schema: { operationId: 'periodsGetMetricPlan', tags: ['periods'], params: idParamSchema, response: { 200: metricPlanSchema } }, ...auth },
    async (req) => unwrap(await deps.getMetricPlan(await deps.resolveViewer(req), brand<PeriodId>(req.params.id))),
  );

  typed.put(
    '/periods/:id/metrics',
    { schema: { operationId: 'periodsUpdateMetricPlan', tags: ['periods'], params: idParamSchema, body: updateMetricPlanSchema, response: { 200: z.object({ version: z.number().int().positive() }).strict() } }, ...auth },
    async (req) => unwrap(await deps.updateMetricPlan(await deps.resolveViewer(req), brand<PeriodId>(req.params.id), req.body)),
  );

  typed.post(
    '/periods',
    {
      schema: {
        operationId: 'periodsCreate',
        tags: ['periods'],
        headers: idempotencyHeadersSchema,
        body: createPeriodBodySchema,
        response: { 201: periodSchema },
      },
      ...auth,
    },
    async (req, reply) => {
      const created = unwrap(
        await deps.createPeriod(await deps.resolveViewer(req), req.body, {
          key: req.headers['idempotency-key'],
          requestHash: hashRequest(req.body),
        }),
      );
      return reply.status(201).send(periodDto(created));
    },
  );
}
