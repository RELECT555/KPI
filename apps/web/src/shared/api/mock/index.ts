import { createMockFetch } from './router';
import type { MockHandlerModule, MockHandlers } from './types';

// The dev mock: answers `/api/*` from fixtures so the web app runs without the
// api (`npm run dev:mock -w @kpi/web`). It is gated by `API_MOCK` in
// shared/config (DEV build + PUBLIC_API_MOCK=1) and never reaches production.
//
// HOW TO ADD A SLICE: write `handlers/<slice>.ts` exporting
//   export const handlers: MockHandlers = { 'GET /metrics': withViewer(...) };
// and add ONE line to `sources` below. Shared data - `fixtures.ts`; helpers
// (envelope, session) - `http.ts`; contract - `types.ts`.
const sources: Array<() => Promise<MockHandlerModule>> = [
  () => import('./handlers/session'),
  () => import('./handlers/periods'),
  () => import('./handlers/team'),
  () => import('./handlers/manager-review'),
  () => import('./handlers/metrics'),
  () => import('./handlers/directories'),
  () => import('./handlers/self-assessment'),
  () => import('./handlers/result'),
  () => import('./handlers/azure'),
  () => import('./handlers/roster'),
];

export type { MockContext, MockHandler, MockHandlers, MockResponse } from './types';

export async function installApiMock(options: { delayMs?: number } = {}): Promise<void> {
  const modules = await Promise.all(sources.map((load) => load()));
  const handlers: MockHandlers = Object.assign({}, ...modules.map((m) => m.handlers));
  window.fetch = createMockFetch(handlers, window.fetch.bind(window), options);
  console.info('[api-mock] /api/* is answered from fixtures. Sign in: manager@kpi.local, employee@kpi.local, admin@kpi.local (any password).');
}
