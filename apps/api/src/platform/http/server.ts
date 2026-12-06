import { randomUUID } from 'node:crypto';
import Fastify, { type FastifyInstance, type FastifyReply } from 'fastify';
import {
  serializerCompiler,
  validatorCompiler,
  hasZodFastifySchemaValidationErrors,
} from 'fastify-type-provider-zod';
import { DomainError } from '../../shared/errors/index.js';
import { TransportError } from './transport-error.js';

// One id per request, end to end: browser/edge -> role -> log line -> error
// envelope (docs/architecture/06-reliability.md §10). An incoming
// `X-Request-Id` from the edge is kept when it looks like an id, so the edge,
// this log and the client's error report share it; otherwise one is made here.
const REQUEST_ID_HEADER = 'x-request-id';
const REQUEST_ID_SHAPE = /^[A-Za-z0-9._-]{8,128}$/;

function requestIdFrom(header: string | string[] | undefined): string {
  const value = Array.isArray(header) ? header[0] : header;
  return value && REQUEST_ID_SHAPE.test(value) ? value : randomUUID();
}

const DOMAIN_STATUS: Record<DomainError['kind'], number> = {
  Validation: 422,
  NotFound: 404,
  Forbidden: 403,
  Conflict: 409,
};

function send(
  reply: FastifyReply,
  status: number,
  body: { error: string; code: string; message: string; meta: Record<string, unknown> },
) {
  // `requestId` in `meta` of every error (docs/backend/02-data-model.md §9): the
  // one thing a user can quote that finds the log line.
  return reply.status(status).send({ ...body, meta: { ...body.meta, requestId: reply.request.id } });
}

// The Fastify instance the api starts from: Zod compilers, request id and THE
// error handler. `http` adds the REST surface on top (./index.ts). One builder,
// so the api can never end up with a second error map.
export function createServer(): FastifyInstance {
  const app = Fastify({
    logger: true,
    // Logged as `reqId` on every line of the request.
    genReqId: (req) => requestIdFrom(req.headers[REQUEST_ID_HEADER]),
  });

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  app.addHook('onRequest', async (req, reply) => {
    reply.header(REQUEST_ID_HEADER, req.id);
  });

  // THE error -> HTTP mapping. It exists exactly once, here. Modules return
  // domain errors and know nothing about status codes; routes rethrow them
  // (`unwrap`) and land here. Every branch emits the same envelope
  // ({ error, code, message, meta }, see error-response.schema.ts).
  app.setErrorHandler((error, req, reply) => {
    if (error instanceof DomainError) {
      return send(reply, DOMAIN_STATUS[error.kind], {
        error: error.kind,
        code: error.code ?? error.kind.toLowerCase(),
        message: error.message,
        meta: error.context ?? {},
      });
    }

    // 401 / 429 / 503 are transport, not domain (D-10).
    if (error instanceof TransportError) {
      if (error.retryAfter !== undefined) reply.header('retry-after', String(error.retryAfter));
      return send(reply, error.status, {
        error: error.status === 401 ? 'Unauthorized' : error.status === 429 ? 'TooManyRequests' : 'Unavailable',
        code: error.code,
        message: error.message,
        meta: error.meta,
      });
    }

    // fastify-type-provider-zod request-validation failures (body / params /
    // querystring / headers) arrive as a plain FastifyError. Same envelope and
    // status a domain Validation error would get.
    if (hasZodFastifySchemaValidationErrors(error)) {
      return send(reply, 422, {
        error: 'Validation',
        code: 'validation.invalid',
        message: error.message,
        meta: {
          issues: error.validation.map((issue) => ({
            instancePath: issue.instancePath,
            keyword: issue.keyword,
            message: issue.message,
          })),
        },
      });
    }

    // Unknown/infrastructural error: log the real error server-side, but never
    // leak error.message (may carry SQL, stack context, internal hostnames).
    req.log.error({ err: error }, 'unhandled error');
    return send(reply, 500, {
      error: 'InternalError',
      code: 'internal',
      message: 'An unexpected error occurred',
      meta: {},
    });
  });

  return app;
}
