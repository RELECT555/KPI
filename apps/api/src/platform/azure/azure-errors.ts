import { TransportError } from '../http/transport-error.js';

// Azure DevOps failures are transport-level 503s: the closed transport set is
// 401 | 429 | 503. The reason is a short fixed phrase; never put a credential,
// a URL with a token or an upstream response body in it.
export const AZURE_RETRY_AFTER_SECONDS = 30;

export const azureNotConfigured = () =>
  new TransportError(
    503,
    'azure.not_configured',
    'Azure DevOps is not configured',
  );

export const azureUnavailable = (reason: string) =>
  new TransportError(
    503,
    'azure.unavailable',
    'Azure DevOps is unavailable',
    { reason },
    AZURE_RETRY_AFTER_SECONDS,
  );
