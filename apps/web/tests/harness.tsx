import type { ReactElement } from 'react';
import { Provider } from 'react-redux';
import { render } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import i18n from '@/shared/i18n/i18n';
import { baseApi } from '@/shared/api';
import { TooltipProvider } from '@/shared/ui';
import { clearToken } from '@/shared/api/authToken';
import { store } from '@/app/store';

// Component-test harness: the REAL store and the REAL generated client, with
// `fetch` replaced by a table of handlers. A test therefore proves the whole
// path a screen takes — hook, cache tag, request, error envelope — without a
// server (docs/architecture/02-engineering.md, level "Компоненты").

export interface StubResponse {
  status?: number;
  body?: unknown;
}

type Handler = (request: Request) => StubResponse | Promise<StubResponse>;
export type Stub = Record<string, StubResponse | Handler>;

export interface ApiCall {
  method: string;
  path: string;
  headers: Headers;
  body: unknown;
}

const realFetch = globalThis.fetch;

/** `{ 'GET /metrics': { body: {...} } }`. Unlisted requests answer 404 and are recorded. */
export function stubApi(stub: Stub): ApiCall[] {
  const calls: ApiCall[] = [];
  globalThis.fetch = (async (input: Request | string | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), 'http://localhost'), init);
    const url = new URL(request.url);
    const path = url.pathname.replace(/^\/api/, '');
    const text = request.method === 'GET' || request.method === 'HEAD' ? '' : await request.clone().text();
    calls.push({ method: request.method, path: path + url.search, headers: request.headers, body: text ? JSON.parse(text) : undefined });

    const entry = stub[`${request.method} ${path}`];
    const { status = 200, body } = entry
      ? typeof entry === 'function'
        ? await entry(request)
        : entry
      : { status: 404, body: { code: 'not_found', error: 'NotFound', message: 'x', meta: {} } };
    return new Response(body === undefined ? null : JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;
  return calls;
}

export function resetApp(): void {
  globalThis.fetch = realFetch;
  clearToken();
  store.dispatch(baseApi.util.resetApiState());
}

export async function useRussian(): Promise<void> {
  await i18n.changeLanguage('ru');
}

export function renderApp(ui: ReactElement) {
  return render(
    <Provider store={store}>
      <I18nextProvider i18n={i18n}>
        <TooltipProvider>{ui}</TooltipProvider>
      </I18nextProvider>
    </Provider>,
  );
}
