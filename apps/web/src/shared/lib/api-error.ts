import type { FetchBaseQueryError } from '@reduxjs/toolkit/query/react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

export interface ApiErrorInfo {
  code: string;
  meta: Record<string, unknown>;
  kind?: string;
  /** From the envelope's `meta.requestId`: finds the server's log line. */
  requestId?: string;
}

interface ApiErrorBody {
  error?: string;
  code?: string;
  message?: string;
  meta?: Record<string, unknown>;
}

function isApiErrorBody(data: unknown): data is ApiErrorBody {
  return typeof data === 'object' && data !== null && 'code' in data;
}

/**
 * Narrows any thrown/rejected value into `{ code, meta, requestId }`.
 * A request that never reached the server is `network`; anything without the
 * envelope is `internal`. The server's `message` is never shown (it is an
 * English developer string): the user sees `errors:<code>`.
 */
export function parseApiError(err: unknown): ApiErrorInfo {
  if (err && typeof err === 'object' && 'status' in err) {
    const { status, data } = err as FetchBaseQueryError;
    if (isApiErrorBody(data) && typeof data.code === 'string') {
      const meta = data.meta ?? {};
      const requestId = typeof meta['requestId'] === 'string' ? meta['requestId'] : undefined;
      return { code: data.code, meta, kind: data.error, ...(requestId ? { requestId } : {}) };
    }
    if (status === 'FETCH_ERROR' || status === 'TIMEOUT_ERROR') return { code: 'network', meta: {} };
  }
  return { code: 'internal', meta: {} };
}

/**
 * The server (or the proxy in front of it) failed with a 5xx: the person's
 * network is fine, and telling them to check it would be wrong.
 */
export function isServerError(err: unknown): boolean {
  if (!err || typeof err !== 'object' || !('status' in err)) return false;
  const e = err as FetchBaseQueryError;
  // A proxy's 502 page is not JSON, so its number is in `originalStatus`.
  const status = e.status === 'PARSING_ERROR' ? e.originalStatus : e.status;
  return typeof status === 'number' && status >= 500;
}

export function errorMessage(err: unknown, t: TFunction): string {
  const { code, meta } = parseApiError(err);
  return t(`errors:${code}`, { ...meta, defaultValue: t('errors:generic') });
}

/** Default path for catch blocks: `const notifyError = useErrorToast();` */
export function useErrorToast() {
  const { t } = useTranslation('errors');
  return (err: unknown) => {
    const { requestId } = parseApiError(err);
    toast.error(errorMessage(err, t), {
      // Quotable in a support request; the server logged the same id.
      ...(requestId ? { description: t('errors:request_id', { requestId: requestId.slice(0, 8) }) } : {}),
    });
  };
}
