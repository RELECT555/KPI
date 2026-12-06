import { fetchBaseQuery } from '@reduxjs/toolkit/query/react';
import type {
  BaseQueryFn,
  FetchArgs,
  FetchBaseQueryError,
} from '@reduxjs/toolkit/query/react';
import { API_BASE_URL } from '@/shared/config';
import { clearToken, getToken } from './authToken';

/**
 * Headers of every request: the session token, and one id per request — browser
 * -> proxy -> api -> log -> error envelope (docs/backend/01-overview.md), so the user can quote the id of a failure.
 */
export function prepareRequestHeaders(headers: Headers): Headers {
  const token = getToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  headers.set('X-Request-Id', crypto.randomUUID());
  return headers;
}

const rawBaseQuery = fetchBaseQuery({ baseUrl: API_BASE_URL, prepareHeaders: prepareRequestHeaders });

// Endpoints whose 401 is an ANSWER for the screen, not an expired session: a
// wrong password must show under the form, not reload the page.
const OWN_401 = new Set(['authLogin']);

const errorCode = (error: FetchBaseQueryError): string | undefined => {
  const data = error.data as { code?: unknown } | undefined;
  return typeof data?.code === 'string' ? data.code : undefined;
};

/**
 * The session ends here, once, for every endpoint: 401 (no or expired session)
 * and 403 `auth.account_disabled` clear the token and HARD-redirect to
 * /login. The hard redirect is deliberate: it tears down the RTKQ cache, so
 * the next user never sees the previous one's data.
 */
export const baseQueryWithReauth: BaseQueryFn<
  string | FetchArgs,
  unknown,
  FetchBaseQueryError
> = async (args, api, extraOptions) => {
  const result = await rawBaseQuery(args, api, extraOptions);
  const error = result.error;
  if (!error || OWN_401.has(api.endpoint)) return result;

  const disabled = error.status === 403 && errorCode(error) === 'auth.account_disabled';
  if (error.status === 401 || disabled) {
    clearToken();
    window.location.href = disabled ? '/login?reason=disabled' : '/login';
  }
  return result;
};
