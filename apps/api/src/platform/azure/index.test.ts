import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DomainError } from '../../shared/errors/index.js';
import { TransportError } from '../http/transport-error.js';
import { createAzureClient, createPatClient, getAllPages, type AzureClient } from './index.js';

type Call = { url: string; headers: Record<string, string> };

const jsonResponse = (body: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
    ...init,
  });

function fakeFetch(respond: (call: Call) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fetchFn: typeof fetch = async (input, init) => {
    const headers: Record<string, string> = {};
    new Headers(init?.headers).forEach((v, k) => {
      headers[k] = v;
    });
    const call = { url: String(input), headers };
    calls.push(call);
    return respond(call);
  };
  return { fetchFn, calls };
}

const rejectsWith = async (
  p: Promise<unknown>,
  status: number,
  code: string,
) => {
  await assert.rejects(p, (e: unknown) => {
    assert.ok(e instanceof TransportError);
    assert.equal(e.status, status);
    assert.equal(e.code, code);
    return true;
  });
};

test('PAT: Basic base64(":" + pat)', async () => {
  const { fetchFn, calls } = fakeFetch(() => jsonResponse({ ok: 1 }));
  const client = createAzureClient(
    { orgUrl: 'https://dev.azure.com/acme', pat: 'secret-pat' },
    fetchFn,
  );
  const res = await client.getJson<{ ok: number }>(
    'https://dev.azure.com/acme/_apis/projects',
  );
  assert.deepEqual(res, { body: { ok: 1 }, continuationToken: null });
  assert.equal(
    calls[0]?.headers['authorization'],
    `Basic ${Buffer.from(':secret-pat').toString('base64')}`,
  );
});

test('Entra: Bearer with the token from the token endpoint; Entra wins over PAT', async () => {
  const { fetchFn, calls } = fakeFetch((call) =>
    call.url.startsWith('https://login.microsoftonline.com/')
      ? jsonResponse({ access_token: 'entra-token', expires_in: 3600 })
      : jsonResponse({}),
  );
  const client = createAzureClient(
    {
      orgUrl: 'https://dev.azure.com/acme',
      pat: 'ignored-pat',
      entra: { tenantId: 'tenant-entra-1', clientId: 'c', clientSecret: 's' },
    },
    fetchFn,
  );
  await client.getJson('https://dev.azure.com/acme/_apis/projects');
  const api = calls.find((c) => c.url.includes('_apis'));
  assert.equal(api?.headers['authorization'], 'Bearer entra-token');
  assert.ok(calls[0]?.url.includes('tenant-entra-1'));
});

test('401, 403 and 5xx answer azure.unavailable with Retry-After 30', async () => {
  for (const status of [401, 403, 500, 503]) {
    const { fetchFn } = fakeFetch(() => new Response('nope', { status }));
    const client = createAzureClient(
      { orgUrl: 'https://dev.azure.com/acme', pat: 'p' },
      fetchFn,
    );
    await assert.rejects(
      client.getJson('https://dev.azure.com/acme/x'),
      (e: unknown) => {
        assert.ok(e instanceof TransportError);
        assert.equal(e.status, 503);
        assert.equal(e.code, 'azure.unavailable');
        assert.equal(e.retryAfter, 30);
        return true;
      },
    );
  }
});

test('network failure answers azure.unavailable without leaking the PAT', async () => {
  const { fetchFn } = fakeFetch(() => {
    throw new Error('connect ECONNREFUSED secret-pat');
  });
  const client = createAzureClient(
    { orgUrl: 'https://dev.azure.com/acme', pat: 'secret-pat' },
    fetchFn,
  );
  await assert.rejects(
    client.getJson('https://dev.azure.com/acme/x'),
    (e: unknown) => {
      assert.ok(e instanceof TransportError);
      assert.equal(e.code, 'azure.unavailable');
      assert.ok(!e.message.includes('secret-pat'));
      assert.ok(!JSON.stringify(e.meta).includes('secret-pat'));
      return true;
    },
  );
});

test('a non-JSON 200 body answers azure.unavailable', async () => {
  const { fetchFn } = fakeFetch(() => new Response('<html>', { status: 200 }));
  const client = createAzureClient(
    { orgUrl: 'https://dev.azure.com/acme', pat: 'p' },
    fetchFn,
  );
  await rejectsWith(
    client.getJson('https://dev.azure.com/acme/x'),
    503,
    'azure.unavailable',
  );
});

test('x-ms-continuationtoken becomes continuationToken', async () => {
  const { fetchFn } = fakeFetch(() =>
    jsonResponse(
      { value: [] },
      { headers: { 'x-ms-continuationtoken': 'tok-1' } },
    ),
  );
  const client = createAzureClient(
    { orgUrl: 'https://dev.azure.com/acme', pat: 'p' },
    fetchFn,
  );
  const res = await client.getJson('https://dev.azure.com/acme/x');
  assert.equal(res.continuationToken, 'tok-1');
});

test('organization is derived from orgUrl', () => {
  const make = (orgUrl: string) =>
    createAzureClient({ orgUrl, pat: 'p' }).organization;
  assert.equal(make('https://dev.azure.com/acme'), 'acme');
  assert.equal(make('https://dev.azure.com/acme/'), 'acme');
  assert.equal(make('https://acme.visualstudio.com'), 'acme');
});

test('null config: getJson throws azure.not_configured', async () => {
  const { fetchFn, calls } = fakeFetch(() => jsonResponse({}));
  const client = createAzureClient(null, fetchFn);
  await rejectsWith(
    client.getJson('https://dev.azure.com/acme/x'),
    503,
    'azure.not_configured',
  );
  assert.equal(calls.length, 0);
});

test('typed client: Basic auth with the typed PAT, the organization by NAME, no redirect followed', async () => {
  let init: RequestInit | undefined;
  const { fetchFn, calls } = fakeFetch(() => jsonResponse({ ok: 1 }));
  const spy: typeof fetch = (input, i) => ((init = i), fetchFn(input, i));
  const client = createPatClient('acme-corp', 'typed-pat', spy);
  assert.equal(client.organization, 'acme-corp');
  await client.getJson('https://dev.azure.com/acme-corp/x');
  assert.equal(calls[0]?.headers['authorization'], `Basic ${Buffer.from(':typed-pat').toString('base64')}`);
  assert.equal(init?.redirect, 'manual');
});

test('typed client: 401, 403 and the 302 to the sign-in page are azure.token_rejected (a 422 domain error, never a 401), without the PAT in it', async () => {
  for (const status of [401, 403, 302]) {
    const { fetchFn } = fakeFetch(() => new Response(null, { status, headers: status === 302 ? { location: 'https://x/_signin' } : {} }));
    const client = createPatClient('acme', 'typed-pat', fetchFn);
    await assert.rejects(client.getJson('https://dev.azure.com/acme/x'), (e: unknown) => {
      assert.ok(e instanceof DomainError);
      assert.equal(e.kind, 'Validation');
      assert.equal(e.code, 'azure.token_rejected');
      assert.ok(!JSON.stringify(e).includes('typed-pat'));
      return true;
    });
  }
});

test('typed client: 404 is azure.organization_not_found; 5xx stays azure.unavailable', async () => {
  const notFound = fakeFetch(() => new Response('<html>404</html>', { status: 404 }));
  await assert.rejects(createPatClient('no-such-org', 'p', notFound.fetchFn).getJson('https://dev.azure.com/x'), (e: unknown) => {
    assert.ok(e instanceof DomainError);
    assert.equal(e.kind, 'Validation');
    assert.equal(e.code, 'azure.organization_not_found');
    return true;
  });
  const boom = fakeFetch(() => new Response('boom', { status: 500 }));
  await rejectsWith(createPatClient('acme', 'p', boom.fetchFn).getJson('https://dev.azure.com/x'), 503, 'azure.unavailable');
});

test('getBinary: the bytes of the answer, asked as an image, with the same Basic auth and no redirect followed', async () => {
  let init: RequestInit | undefined;
  const { fetchFn, calls } = fakeFetch(() => new Response(Uint8Array.from([9, 8, 7]), { status: 200, headers: { 'content-type': 'image/png' } }));
  const spy: typeof fetch = (input, i) => ((init = i), fetchFn(input, i));
  const client = createPatClient('acme', 'typed-pat', spy);
  assert.deepEqual([...(await client.getBinary('https://vssps.dev.azure.com/acme/x'))], [9, 8, 7]);
  assert.equal(calls[0]?.headers['authorization'], `Basic ${Buffer.from(':typed-pat').toString('base64')}`);
  assert.equal(calls[0]?.headers['accept'], 'image/*');
  assert.equal(init?.redirect, 'manual');
});

test('getBinary: 404 keeps its status for the caller (not an unknown organization), a body too large is not read', async () => {
  const missing = fakeFetch(() => new Response('', { status: 404 }));
  await assert.rejects(createPatClient('acme', 'p', missing.fetchFn).getBinary('https://x/y'), (e: unknown) => {
    assert.ok(e instanceof TransportError);
    assert.equal(e.code, 'azure.unavailable');
    assert.equal(e.meta['upstreamStatus'], 404);
    return true;
  });
  const huge = fakeFetch(() => new Response('x', { status: 200, headers: { 'content-length': '5000000' } }));
  await rejectsWith(createPatClient('acme', 'p', huge.fetchFn).getBinary('https://x/y'), 503, 'azure.unavailable');
});

function pagedClient(pages: { value: number[]; token: string | null }[]): {
  client: AzureClient;
  urls: string[];
} {
  const urls: string[] = [];
  let i = 0;
  const client: AzureClient = {
    organization: 'acme',
    getJson: async <T>(url: string) => {
      urls.push(url);
      const page = pages[i++];
      if (!page) throw new Error('no more pages');
      // The body is whatever the test's `items` selector expects.
      return { body: page as T, continuationToken: page.token };
    },
  };
  return { client, urls };
}

test('getAllPages concatenates pages by continuationToken', async () => {
  const { client, urls } = pagedClient([
    { value: [1, 2], token: 'a' },
    { value: [3], token: null },
  ]);
  const items = await getAllPages<{ value: number[] }, number>(
    client,
    (t) => `https://x/list${t === null ? '' : `?ct=${t}`}`,
    (b) => b.value,
  );
  assert.deepEqual(items, [1, 2, 3]);
  assert.deepEqual(urls, ['https://x/list', 'https://x/list?ct=a']);
});

test('getAllPages: a repeated token is azure.unavailable', async () => {
  const { client } = pagedClient([
    { value: [1], token: 'a' },
    { value: [2], token: 'a' },
  ]);
  await rejectsWith(
    getAllPages<{ value: number[] }, number>(
      client,
      () => 'https://x',
      (b) => b.value,
    ),
    503,
    'azure.unavailable',
  );
});

test('getAllPages: an empty first page is an empty list', async () => {
  const { client } = pagedClient([{ value: [], token: null }]);
  const items = await getAllPages<{ value: number[] }, number>(
    client,
    () => 'https://x',
    (b) => b.value,
  );
  assert.deepEqual(items, []);
});
