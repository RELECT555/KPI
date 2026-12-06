import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import Fastify from 'fastify';

// ./index.js transitively imports platform/config, which THROWS at import time
// unless required env is present; seed it before the dynamic import.
process.env.DATABASE_URL ??= 'postgres://test:test@localhost:5432/test';
const { createShutdown } = await import('./index.js');

test('SIGTERM lets the in-flight request finish, then closes resources and exits 0', async () => {
  const events: string[] = [];
  const app = Fastify();
  app.get('/slow', async () => {
    await delay(200);
    events.push('request finished');
    return { done: true };
  });
  await app.listen({ port: 0, host: '127.0.0.1' });
  const address = app.server.address();
  assert.ok(address && typeof address === 'object');
  const { port } = address;

  const exits: number[] = [];
  const shutdown = createShutdown({
    app,
    resources: [
      {
        name: 'database',
        close: async () => {
          events.push('database closed');
        },
      },
    ],
    timeoutMs: 5_000,
    exit: (code) => exits.push(code),
  });

  const pending = fetch(`http://127.0.0.1:${port}/slow`);
  await delay(50);
  const done = shutdown('SIGTERM');

  const res = await pending;
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { done: true });
  await done;

  assert.deepEqual(events, ['request finished', 'database closed']);
  assert.deepEqual(exits, [0]);
});

test('a hung resource cannot outlive the deadline: exit 1, once', async () => {
  const app = Fastify();
  const exits: number[] = [];
  const shutdown = createShutdown({
    app,
    resources: [{ name: 'stuck', close: () => new Promise<void>(() => {}) }],
    timeoutMs: 50,
    exit: (code) => exits.push(code),
  });

  void shutdown('SIGTERM');
  void shutdown('SIGINT');
  await delay(150);

  assert.deepEqual(exits, [1]);
});

test('a failing resource does not stop the others; exit code is 1', async () => {
  const app = Fastify();
  const closed: string[] = [];
  const exits: number[] = [];
  const shutdown = createShutdown({
    app,
    resources: [
      {
        name: 'cache',
        close: async () => {
          throw new Error('already closed');
        },
      },
      {
        name: 'database',
        close: async () => {
          closed.push('database');
        },
      },
    ],
    timeoutMs: 5_000,
    exit: (code) => exits.push(code),
  });

  await shutdown('SIGTERM');

  assert.deepEqual(closed, ['database']);
  assert.deepEqual(exits, [1]);
});
