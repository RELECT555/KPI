import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createServer } from './server.js';

// createServer does not read the config module, so no environment is needed.
// The login throttle keys on req.ip (platform/di), so what req.ip resolves to
// behind a proxy decides whether every user shares one bucket.

async function ipSeenBy(
  options: Parameters<typeof createServer>[0],
  forwardedFor: string,
): Promise<string> {
  const app = createServer(options);
  app.get('/ip', async (req) => ({ ip: req.ip }));
  try {
    const res = await app.inject({
      method: 'GET',
      url: '/ip',
      remoteAddress: '10.0.0.1',
      headers: { 'x-forwarded-for': forwardedFor },
    });
    return (res.json() as { ip: string }).ip;
  } finally {
    await app.close();
  }
}

test('by default X-Forwarded-For is ignored: the socket address is the client', async () => {
  assert.equal(await ipSeenBy(undefined, '203.0.113.7'), '10.0.0.1');
});

test('trustProxy 1: the address the trusted proxy saw is the client', async () => {
  assert.equal(await ipSeenBy({ trustProxy: 1 }, '203.0.113.7'), '203.0.113.7');
});

test('trustProxy 1: a first entry forged by the client is ignored', async () => {
  assert.equal(
    await ipSeenBy({ trustProxy: 1 }, '198.51.100.9, 203.0.113.7'),
    '203.0.113.7',
  );
});
