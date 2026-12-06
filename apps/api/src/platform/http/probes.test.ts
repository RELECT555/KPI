import { test } from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';

// ./probes.js imports platform/db -> platform/config, which THROWS at import
// time unless required env is present. postgres() connects lazily; no test
// below issues a query.
process.env.DATABASE_URL ??= 'postgres://test:test@localhost:5432/test';
const { registerProbes } = await import('./probes.js');

test('/health answers without touching dependencies and names the role', async () => {
  const app = Fastify();
  registerProbes(app, 'http', [
    {
      name: 'database',
      check: async () => {
        throw new Error('down');
      },
    },
  ]);

  const res = await app.inject({ method: 'GET', url: '/health' });

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.json(), { status: 'ok', role: 'http' });
});

test('/readiness is 503 when a hard dependency fails, naming it', async () => {
  const app = Fastify();
  registerProbes(app, 'http', [
    { name: 'database', check: async () => 1 },
    {
      name: 'queue',
      check: async () => {
        throw new Error('connection refused');
      },
    },
  ]);

  const res = await app.inject({ method: 'GET', url: '/readiness' });

  assert.equal(res.statusCode, 503);
  assert.deepEqual(res.json(), {
    status: 'error',
    role: 'http',
    message: 'queue unavailable',
  });
});

test('/readiness is 200 when every check passes', async () => {
  const app = Fastify();
  registerProbes(app, 'http', [{ name: 'database', check: async () => 1 }]);

  const res = await app.inject({ method: 'GET', url: '/readiness' });

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.json(), { status: 'ok', role: 'http' });
});
