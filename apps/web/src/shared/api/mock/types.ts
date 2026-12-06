// Contract of the dev mock (no api needed). A handler table has the same shape
// as `Stub` in tests/harness.tsx: key `'METHOD /path'` (no `/api` prefix), value
// a ready response or a function. Two additions for real screens: `:param`
// segments in the key, and a second argument with the parsed request.

export interface MockResponse {
  status?: number;
  body?: unknown;
  headers?: Record<string, string>;
}

export interface MockContext {
  /** `:name` segments of the matched key: `'GET /reviews/:id'` -> `{ id }`. */
  params: Record<string, string>;
  query: URLSearchParams;
  /** Parsed JSON body of a non-GET request; `undefined` when there is none. */
  body: unknown;
}

export type MockHandler = (request: Request, ctx: MockContext) => MockResponse | Promise<MockResponse>;

/** `{ 'GET /metrics': { body: {...} }, 'PATCH /metrics/:id': (req, ctx) => ... }` */
export type MockHandlers = Record<string, MockResponse | MockHandler>;

/** What `mock/handlers/<slice>.ts` exports: `export const handlers: MockHandlers = {...}`. */
export interface MockHandlerModule {
  handlers: MockHandlers;
}
