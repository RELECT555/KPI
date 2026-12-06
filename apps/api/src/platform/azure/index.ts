import type { AzureConfig } from '../config/index.js';
import { azureNotConfigured, azureUnavailable } from './azure-errors.js';
import { forgetEntraToken, getEntraAccessToken } from './entra-token.js';

export type { AzureConfig } from '../config/index.js';
export { azureNotConfigured, azureUnavailable } from './azure-errors.js';

// Low-level read access to Azure DevOps. It knows credentials and paging
// headers; what the bodies mean is for the callers.
export interface AzureClient {
  readonly organization: string;
  getJson<T>(
    url: string,
  ): Promise<{ body: T; continuationToken: string | null }>;
}

const REQUEST_TIMEOUT_MS = 30_000;

// `https://dev.azure.com/acme` and `https://acme.visualstudio.com` -> `acme`.
function organizationOf(orgUrl: string): string {
  let url: URL;
  try {
    url = new URL(orgUrl);
  } catch {
    return '';
  }
  if (url.hostname.endsWith('.visualstudio.com')) {
    return url.hostname.slice(0, -'.visualstudio.com'.length);
  }
  const first = url.pathname.split('/').find((s) => s !== '');
  return first === undefined ? '' : decodeURIComponent(first);
}

async function authorization(
  config: AzureConfig,
  fetchFn: typeof fetch,
): Promise<string> {
  // The Entra app wins when both are configured.
  if (config.entra) {
    return `Bearer ${await getEntraAccessToken(config.entra, fetchFn)}`;
  }
  if (config.pat) {
    return `Basic ${Buffer.from(`:${config.pat}`).toString('base64')}`;
  }
  throw azureNotConfigured();
}

export function createAzureClient(
  config: AzureConfig | null,
  fetchFn: typeof fetch = fetch,
): AzureClient {
  if (config === null) {
    return {
      organization: '',
      getJson: () => Promise.reject(azureNotConfigured()),
    };
  }
  return {
    organization: organizationOf(config.orgUrl),
    async getJson<T>(url: string) {
      const header = await authorization(config, fetchFn);
      let response: Response;
      try {
        response = await fetchFn(url, {
          headers: { Authorization: header, Accept: 'application/json' },
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
      } catch {
        throw azureUnavailable('request failed');
      }
      if (!response.ok) {
        // A refused Entra token may just be stale: renew it on the next call.
        if (response.status === 401 && config.entra) {
          forgetEntraToken(config.entra);
        }
        throw azureUnavailable(`status ${response.status}`);
      }
      let body: T;
      try {
        // The shape is the caller's contract; callers validate what they read.
        body = (await response.json()) as T;
      } catch {
        throw azureUnavailable('unreadable response');
      }
      return {
        body,
        continuationToken: response.headers.get('x-ms-continuationtoken'),
      };
    },
  };
}

// Walks every page of a continuation-token list. A token seen twice means the
// server is looping: fail instead of spinning.
export async function getAllPages<Body, Item>(
  client: AzureClient,
  urlFor: (continuationToken: string | null) => string,
  items: (body: Body) => readonly Item[],
): Promise<Item[]> {
  const all: Item[] = [];
  const seen = new Set<string>();
  let token: string | null = null;
  do {
    const page: { body: Body; continuationToken: string | null } =
      await client.getJson<Body>(urlFor(token));
    all.push(...items(page.body));
    token = page.continuationToken;
    if (token !== null) {
      if (seen.has(token)) throw azureUnavailable('repeated page token');
      seen.add(token);
    }
  } while (token !== null);
  return all;
}
