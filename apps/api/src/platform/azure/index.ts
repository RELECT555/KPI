import type { AzureConfig } from '../config/index.js';
import { TransportError } from '../http/transport-error.js';
import {
  azureNotConfigured,
  azureOrganizationNotFound,
  azureTokenRejected,
  azureUnavailable,
} from './azure-errors.js';
import { forgetEntraToken, getEntraAccessToken } from './entra-token.js';

export type { AzureConfig } from '../config/index.js';
export {
  azureNotConfigured,
  azureOrganizationNotFound,
  azureTokenRejected,
  azureUnavailable,
} from './azure-errors.js';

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

/** The bytes of a binary answer (a picture), for the callers that ask for one. */
export interface AzureBinaryClient {
  getBinary(url: string): Promise<Uint8Array>;
}

// A picture is a few kilobytes; a body past this is not one, and is not read into memory.
const MAX_BINARY_BYTES = 1_000_000;

export function createAzureClient(
  config: AzureConfig | null,
  fetchFn: typeof fetch = fetch,
): AzureClient & AzureBinaryClient {
  if (config === null) {
    return {
      organization: '',
      getJson: () => Promise.reject(azureNotConfigured()),
      getBinary: () => Promise.reject(azureNotConfigured()),
    };
  }
  // One request, checked: what is returned is an answer with a 2xx status.
  async function send(url: string, accept: string): Promise<Response> {
    const header = await authorization(config as AzureConfig, fetchFn);
    let response: Response;
    try {
      response = await fetchFn(url, {
        headers: { Authorization: header, Accept: accept },
        // A refused token is answered with a 302 to the sign-in page: never follow it into HTML.
        redirect: 'manual',
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch {
      throw azureUnavailable('request failed');
    }
    if (!response.ok) {
      // A refused Entra token may just be stale: renew it on the next call.
      if (response.status === 401 && config?.entra) {
        forgetEntraToken(config.entra);
      }
      throw azureUnavailable(`status ${response.status}`, response.status);
    }
    return response;
  }
  return {
    organization: organizationOf(config.orgUrl),
    async getJson<T>(url: string) {
      const response = await send(url, 'application/json');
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
    async getBinary(url: string) {
      const response = await send(url, 'image/*');
      if (Number(response.headers.get('content-length') ?? 0) > MAX_BINARY_BYTES) {
        throw azureUnavailable('answer too large');
      }
      try {
        const body = new Uint8Array(await response.arrayBuffer());
        if (body.byteLength > MAX_BINARY_BYTES) throw new Error('too large');
        return body;
      } catch {
        throw azureUnavailable('unreadable response');
      }
    },
  };
}

// A client for one call made with what a person typed: the organization NAME and a token. It is
// built for that call and forgotten afterwards. Azure refusing the token (401, 403, or the 302 to
// the sign-in page) and not knowing the organization (404) are the person's to fix, not an outage.
export function createPatClient(
  organization: string,
  pat: string,
  fetchFn: typeof fetch = fetch,
): AzureClient & AzureBinaryClient {
  const inner = createAzureClient(
    { orgUrl: `https://dev.azure.com/${encodeURIComponent(organization)}`, pat },
    fetchFn,
  );
  return {
    organization: inner.organization,
    // A missing picture (404) is not a missing organization: bytes are passed through as they come.
    getBinary: (url) => inner.getBinary(url),
    async getJson<T>(url: string) {
      try {
        return await inner.getJson<T>(url);
      } catch (e) {
        const status = e instanceof TransportError ? e.meta['upstreamStatus'] : undefined;
        if (status === 404) throw azureOrganizationNotFound();
        if (status === 401 || status === 403 || status === 302) throw azureTokenRejected();
        throw e;
      }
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
