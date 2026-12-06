import { describe, expect, test } from '@rstest/core';
import { createMockFetch } from './router';

const realFetch = (async () => new Response('real')) as unknown as typeof fetch;

const mock = createMockFetch(
  {
    'GET /metrics/summary': { body: { which: 'summary' } },
    'GET /metrics/:id': (_request, { params }) => ({ body: { which: 'one', id: params['id'] } }),
    'POST /metrics': (_request, { body }) => ({ status: 201, body }),
    'DELETE /metrics/:id': { status: 204 },
  },
  realFetch,
  { delayMs: 0 },
);

const call = (path: string, init?: RequestInit) => mock(new URL(path, location.origin).toString(), init);

describe('createMockFetch', () => {
  test('a literal path wins over a :param one', async () => {
    expect(await (await call('/api/metrics/summary')).json()).toEqual({ which: 'summary' });
    expect(await (await call('/api/metrics/42')).json()).toEqual({ which: 'one', id: '42' });
  });

  test('hands the parsed JSON body to the handler', async () => {
    const response = await call('/api/metrics', { method: 'POST', body: JSON.stringify({ title: 'T' }) });
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ title: 'T' });
  });

  test('204 carries no body', async () => {
    const response = await call('/api/metrics/1', { method: 'DELETE' });
    expect(response.status).toBe(204);
    expect(await response.text()).toBe('');
  });

  test('an unknown route answers a 404 error envelope', async () => {
    const response = await call('/api/nope');
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ error: 'NotFound', code: 'not_found' });
  });

  test('anything outside /api passes through to the real fetch', async () => {
    expect(await (await call('/static/app.js')).text()).toBe('real');
  });
});
