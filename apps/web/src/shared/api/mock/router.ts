import type { MockContext, MockHandler, MockHandlers, MockResponse } from './types';

interface Route {
  method: string;
  segments: string[];
  handler: MockResponse | MockHandler;
  params: number;
}

function compile(handlers: MockHandlers): Route[] {
  const routes = Object.entries(handlers).map(([key, handler]) => {
    const [method = '', path = ''] = key.split(' ');
    const segments = path.split('/').filter(Boolean);
    return { method, segments, handler, params: segments.filter((s) => s.startsWith(':')).length };
  });
  // Literal paths win over `:param` ones: `/metrics/summary` before `/metrics/:id`.
  return routes.sort((a, b) => a.params - b.params);
}

function match(route: Route, method: string, segments: string[]): Record<string, string> | undefined {
  if (route.method !== method || route.segments.length !== segments.length) return undefined;
  const params: Record<string, string> = {};
  for (const [i, want] of route.segments.entries()) {
    const got = segments[i] as string;
    if (want.startsWith(':')) params[want.slice(1)] = decodeURIComponent(got);
    else if (want !== got) return undefined;
  }
  return params;
}

export interface MockFetchOptions {
  /** Pretend network latency so loading states are visible. Default 220 ms. */
  delayMs?: number;
  /** Requests under this path prefix are answered by the mock; the rest pass through. */
  prefix?: string;
}

const notFoundBody = (method: string, path: string): MockResponse => ({
  status: 404,
  body: {
    error: 'NotFound',
    code: 'not_found',
    message: `Mock has no handler for ${method} ${path}`,
    meta: { requestId: crypto.randomUUID() },
  },
});

/** A `fetch` that answers `${prefix}/*` from the handler table and forwards everything else. */
export function createMockFetch(handlers: MockHandlers, realFetch: typeof fetch, options: MockFetchOptions = {}): typeof fetch {
  const { delayMs = 220, prefix = '/api' } = options;
  const routes = compile(handlers);

  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), location.origin), init);
    const url = new URL(request.url);
    if (url.origin !== location.origin || !(url.pathname === prefix || url.pathname.startsWith(`${prefix}/`))) {
      return realFetch(input, init);
    }

    const path = url.pathname.slice(prefix.length) || '/';
    const segments = path.split('/').filter(Boolean);
    const text = request.method === 'GET' || request.method === 'HEAD' ? '' : await request.clone().text();
    let body: unknown;
    try {
      body = text ? JSON.parse(text) : undefined;
    } catch {
      body = undefined;
    }

    let response: MockResponse | undefined;
    for (const route of routes) {
      const params = match(route, request.method, segments);
      if (!params) continue;
      const ctx: MockContext = { params, query: url.searchParams, body };
      response = typeof route.handler === 'function' ? await route.handler(request, ctx) : route.handler;
      break;
    }
    if (!response) {
      console.warn(`[api-mock] no handler for ${request.method} ${path}`);
      response = notFoundBody(request.method, path);
    }

    if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
    const { status = 200, body: out, headers = {} } = response;
    // A handler may answer a text body (CSV export) by setting a `text/*` content-type: it goes out as is.
    const asText = typeof out === 'string' && headers['content-type']?.startsWith('text/');
    return new Response(out === undefined || status === 204 ? null : asText ? out : JSON.stringify(out), {
      status,
      headers: { 'content-type': 'application/json', 'x-request-id': crypto.randomUUID(), ...headers },
    });
  }) as typeof fetch;
}
