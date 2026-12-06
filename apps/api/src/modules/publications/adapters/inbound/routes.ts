import type { FastifyInstance, onRequestAsyncHookHandler } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { ResolveViewer } from '../../../../platform/auth/viewer.js';
import { idempotencyHeadersSchema, idParamSchema, unwrap } from '../../../../platform/http/route-kit.js';
import { hashRequest } from '../../../../platform/idempotency/index.js';
import { brand, type PeriodId } from '../../../../shared/ids/index.js';
import type { PeriodDto } from '../../../periods/ports/index.js';
import type { makeExportResults } from '../../application/export-results.js';
import type { makeGetMyResult } from '../../application/get-my-result.js';
import type { makeGetReadiness } from '../../application/get-readiness.js';
import type { makeGetTeamResults } from '../../application/get-team-results.js';
import type { makePublishPeriod } from '../../application/publish-period.js';
import {
  csvSchema,
  myResultSchema,
  periodParamSchema,
  publishBodySchema,
  publishedPeriodSchema,
  readinessSchema,
  teamResultSchema,
} from './publications.schemas.js';

export interface PublicationRouteDeps {
  authenticate: onRequestAsyncHookHandler;
  resolveViewer: ResolveViewer;
  getReadiness: ReturnType<typeof makeGetReadiness>;
  publishPeriod: ReturnType<typeof makePublishPeriod>;
  getMyResult: ReturnType<typeof makeGetMyResult>;
  getTeamResults: ReturnType<typeof makeGetTeamResults>;
  exportResults: ReturnType<typeof makeExportResults>;
}

const asPeriod = (id: string) => brand<PeriodId>(id);

const periodDto = (p: PeriodDto) => ({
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

export function registerPublicationRoutes(app: FastifyInstance, deps: PublicationRouteDeps): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();
  // onRequest, not preHandler: an anonymous caller is turned away before its
  // body is parsed (401, never a 422 that describes the schema).
  const auth = { onRequest: [deps.authenticate] };

  typed.get(
    '/periods/:id/readiness',
    { schema: { operationId: 'periodsReadiness', tags: ['publications'], params: idParamSchema, response: { 200: readinessSchema } }, ...auth },
    async (req) => unwrap(await deps.getReadiness(await deps.resolveViewer(req), asPeriod(req.params.id))),
  );

  typed.post(
    '/periods/:id/publish',
    {
      schema: {
        operationId: 'periodsPublish',
        tags: ['publications'],
        params: idParamSchema,
        headers: idempotencyHeadersSchema,
        body: publishBodySchema,
        response: { 200: publishedPeriodSchema },
      },
      ...auth,
    },
    async (req) =>
      periodDto(
        unwrap(
          await deps.publishPeriod(await deps.resolveViewer(req), asPeriod(req.params.id), req.body, {
            key: req.headers['idempotency-key'],
            requestHash: hashRequest(req.body),
          }),
        ),
      ),
  );

  // A static segment beats a parameter in find-my-way; `/results/me` is not an id anyway.
  typed.get(
    '/periods/:periodId/results/me',
    { schema: { operationId: 'resultsMe', tags: ['publications'], params: periodParamSchema, response: { 200: myResultSchema } }, ...auth },
    async (req) => unwrap(await deps.getMyResult(await deps.resolveViewer(req), asPeriod(req.params.periodId))),
  );

  typed.get(
    '/periods/:periodId/results',
    { schema: { operationId: 'resultsTeam', tags: ['publications'], params: periodParamSchema, response: { 200: teamResultSchema } }, ...auth },
    async (req) => unwrap(await deps.getTeamResults(await deps.resolveViewer(req), asPeriod(req.params.periodId))),
  );

  typed.get(
    '/periods/:periodId/results.csv',
    { schema: { operationId: 'resultsExport', tags: ['publications'], params: periodParamSchema, response: { 200: csvSchema } }, ...auth },
    async (req, reply) => {
      const file = unwrap(await deps.exportResults(await deps.resolveViewer(req), asPeriod(req.params.periodId)));
      // Not JSON: a string sent with another content type goes out as it is, bypassing the serializer.
      return reply
        .header('content-type', 'text/csv; charset=utf-8')
        .header('content-disposition', `attachment; filename="${file.filename}"`)
        .header('cache-control', 'no-store')
        .send(file.csv);
    },
  );
}
