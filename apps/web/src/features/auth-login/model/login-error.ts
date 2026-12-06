import type { TFunction } from 'i18next';
import { errorMessage, parseApiError } from '@/shared/lib';

/**
 * What the sign-in form says under the button. A wrong password is an answer
 * for this screen, so it is written in place, not toasted. Only the throttle
 * needs a number: `retryAfter` seconds from the envelope, shown in minutes.
 * Everything else goes through `errors:<code>`; the server's English message is
 * never shown.
 */
export function loginErrorMessage(err: unknown, t: TFunction): string {
  const { code, meta } = parseApiError(err);
  if (code === 'auth.rate_limited') {
    const seconds = typeof meta['retryAfter'] === 'number' ? meta['retryAfter'] : 60;
    return t('auth:rate_limited', { minutes: Math.max(1, Math.ceil(seconds / 60)) });
  }
  return errorMessage(err, t);
}
