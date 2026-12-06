import { ValidationError } from '../../shared/errors/index.js';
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

// The organization a person typed does not exist in Azure DevOps (a typo, most likely).
export const azureOrganizationNotFound = () =>
  new ValidationError(
    'Azure DevOps organization not found',
    {},
    'azure.organization_not_found',
  );

// `upstreamStatus` is the HTTP status Azure answered with, when it answered.
export const azureUnavailable = (reason: string, upstreamStatus?: number) =>
  new TransportError(
    503,
    'azure.unavailable',
    'Azure DevOps is unavailable',
    upstreamStatus === undefined ? { reason } : { reason, upstreamStatus },
    AZURE_RETRY_AFTER_SECONDS,
  );

// The token a person typed was refused. A domain 422, never a transport 401:
// the web client signs the user out on 401, and their session is fine.
export const azureTokenRejected = () =>
  new ValidationError(
    'Azure DevOps rejected the token',
    {},
    'azure.token_rejected',
  );
