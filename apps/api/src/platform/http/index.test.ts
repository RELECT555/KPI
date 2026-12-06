import { test } from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import { ConflictError } from '../../shared/errors/index.js';
import { tooManyRequests, unauthorized } from './transport-error.js';

// Exercises the shared HTTP error envelope ({ error, code, message, meta }) for
// all three paths that can produce a non-2xx: a DomainError thrown by a route, a
// Zod request-validation failure, and an unhandled infrastructural error.
// Routes are registered ad hoc via AppDeps.registerRoutes — no DB or DI wiring
// needed, since none of these paths touch either.
//
// ./index.js (buildApp) transitively imports platform/config, which THROWS at
// import time unless required env is present. Static imports are evaluated
// before this file's own top-level code runs, so seed the minimum env first
// (only if unset) and import buildApp dynamically. This keeps the test runnable
// without the dev stack up. postgres() connects lazily and no test below issues
// a query.
process.env.DATABASE_URL ??= 'postgres://test:test@localhost:5432/test';
const { buildApp } = await import('./index.js');

test('DomainError is mapped to its kind status, with code + meta from context', async () => {
  const app = await buildApp({
    registerRoutes: (fastify) => {
      fastify.get('/__test/conflict', async () => {
        throw new ConflictError(
          'Version mismatch',
          { expectedVersion: 3 },
          'order.version_conflict',
        );
      });
    },
  });

  const res = await app.inject({
    method: 'GET',
    url: '/__test/conflict',
    headers: { 'x-request-id': 'edge-request-0001' },
  });

  assert.equal(res.statusCode, 409);
  assert.deepEqual(res.json(), {
    error: 'Conflict',
    code: 'order.version_conflict',
    message: 'Version mismatch',
    // The edge's id is kept: browser, edge, log and envelope share one id.
    meta: { expectedVersion: 3, requestId: 'edge-request-0001' },
  });
  assert.equal(res.headers['x-request-id'], 'edge-request-0001');
});

test('Zod request-validation failure uses the same envelope with 422', async () => {
  const app = await buildApp({
    registerRoutes: (fastify) => {
      fastify.route({
        method: 'POST',
        url: '/__test/validate',
        schema: { body: z.object({ name: z.string().min(1) }) },
        handler: async () => ({ ok: true }),
      });
    },
  });

  const res = await app.inject({
    method: 'POST',
    url: '/__test/validate',
    payload: { name: 123 },
  });

  assert.equal(res.statusCode, 422);
  const body = res.json();
  assert.equal(body.error, 'Validation');
  assert.equal(body.code, 'validation.invalid');
  assert.ok(Array.isArray(body.meta.issues));
});

test('unknown error returns a generic 500 and never leaks the message', async () => {
  const app = await buildApp({
    registerRoutes: (fastify) => {
      fastify.get('/__test/boom', async () => {
        throw new Error('connection string postgres://user:hunter2@db');
      });
    },
  });

  const res = await app.inject({ method: 'GET', url: '/__test/boom' });

  assert.equal(res.statusCode, 500);
  const body = res.json();
  assert.equal(body.message, 'An unexpected error occurred');
  assert.doesNotMatch(JSON.stringify(body), /hunter2/);
});

test('a malformed incoming request id is replaced, and every error carries one', async () => {
  const app = await buildApp({
    registerRoutes: (fastify) => {
      fastify.get('/__test/boom2', async () => {
        throw new Error('boom');
      });
    },
  });

  const res = await app.inject({
    method: 'GET',
    url: '/__test/boom2',
    headers: { 'x-request-id': 'bad id with spaces' },
  });

  const { requestId } = res.json().meta;
  assert.equal(typeof requestId, 'string');
  assert.notEqual(requestId, 'bad id with spaces');
  assert.equal(res.headers['x-request-id'], requestId);
});

test('transport: 401 and 429 leave through the same envelope, 429 with Retry-After', async () => {
  const app = await buildApp({
    registerRoutes: (fastify) => {
      fastify.get('/__test/401', async () => {
        throw unauthorized();
      });
      fastify.get('/__test/429', async () => {
        throw tooManyRequests('auth.rate_limited', 42);
      });
    },
  });

  const r401 = await app.inject({ method: 'GET', url: '/__test/401' });
  assert.equal(r401.statusCode, 401);
  assert.equal(r401.json().code, 'auth.required');

  const r429 = await app.inject({ method: 'GET', url: '/__test/429' });
  assert.equal(r429.statusCode, 429);
  assert.equal(r429.json().code, 'auth.rate_limited');
  assert.equal(r429.json().meta.retryAfter, 42);
  assert.equal(r429.headers['retry-after'], '42');
});
