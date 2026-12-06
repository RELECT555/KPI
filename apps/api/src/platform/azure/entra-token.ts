import { systemClock, type Clock } from '../clock/index.js';
import { azureUnavailable } from './azure-errors.js';

// Resource id of Azure DevOps in Microsoft Entra ID; `/.default` asks for the
// access the app registration was granted.
export const AZURE_DEVOPS_RESOURCE_SCOPE =
  '499b84ac-1321-427f-aa17-267ca6975798/.default';

export type EntraAppCredentials = {
  tenantId: string;
  clientId: string;
  clientSecret: string;
};

const TOKEN_TIMEOUT_MS = 15_000;
// A token is renewed this long before Entra says it expires.
const EXPIRY_MARGIN_MS = 120_000;
const DEFAULT_LIFETIME_SECONDS = 3600;

type CachedToken = { token: string; expiresAt: number };
const cache = new Map<string, CachedToken>();
const inflight = new Map<string, Promise<string>>();

const cacheKey = (app: EntraAppCredentials) =>
  `${app.tenantId}\n${app.clientId}\n${app.clientSecret}`;

// Forgets the cached token, e.g. after Azure DevOps answered 401 to it.
export function forgetEntraToken(app: EntraAppCredentials): void {
  cache.delete(cacheKey(app));
}

// Access token for the app (OAuth 2.0 client credentials). Tokens live about an
// hour and are cached per app; parallel callers share one request. The secret
// never appears in an error.
export async function getEntraAccessToken(
  app: EntraAppCredentials,
  fetchFn: typeof fetch = fetch,
  clock: Clock = systemClock,
): Promise<string> {
  const key = cacheKey(app);
  const cached = cache.get(key);
  if (cached && cached.expiresAt - EXPIRY_MARGIN_MS > clock.now().getTime()) {
    return cached.token;
  }
  const running = inflight.get(key);
  if (running) return running;
  const task = requestToken(app, fetchFn, clock)
    .then((fresh) => {
      cache.set(key, fresh);
      return fresh.token;
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, task);
  return task;
}

async function requestToken(
  app: EntraAppCredentials,
  fetchFn: typeof fetch,
  clock: Clock,
): Promise<CachedToken> {
  let response: Response;
  try {
    response = await fetchFn(
      `https://login.microsoftonline.com/${encodeURIComponent(app.tenantId)}/oauth2/v2.0/token`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'client_credentials',
          client_id: app.clientId,
          client_secret: app.clientSecret,
          scope: AZURE_DEVOPS_RESOURCE_SCOPE,
        }),
        signal: AbortSignal.timeout(TOKEN_TIMEOUT_MS),
      },
    );
  } catch {
    throw azureUnavailable('entra unreachable');
  }
  const body: unknown = await response.json().catch(() => null);
  const token = readToken(body);
  if (!response.ok || token === null) {
    throw azureUnavailable(`entra token not issued (${response.status})`);
  }
  return {
    token: token.accessToken,
    expiresAt: clock.now().getTime() + token.expiresIn * 1000,
  };
}

function readToken(
  body: unknown,
): { accessToken: string; expiresIn: number } | null {
  if (typeof body !== 'object' || body === null) return null;
  const accessToken = 'access_token' in body ? body.access_token : undefined;
  if (typeof accessToken !== 'string' || accessToken === '') return null;
  const expiresIn = 'expires_in' in body ? body.expires_in : undefined;
  return {
    accessToken,
    expiresIn:
      typeof expiresIn === 'number' && expiresIn > 0
        ? expiresIn
        : DEFAULT_LIFETIME_SECONDS,
  };
}
