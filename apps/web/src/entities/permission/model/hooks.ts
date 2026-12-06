import { useAccessMeQuery } from '../api';
import { can } from '../lib/can';

/** `GET /access/me`, re-read when the window regains focus: a revoked action disappears without a reload. */
export function useAccessMe() {
  return useAccessMeQuery(undefined, { refetchOnFocus: true });
}

/**
 * Check for a whole surface. Resolve it ONCE at the top of a widget or feature,
 * not per row. `false` until the answer arrives.
 */
export function useCan(action: string): boolean {
  const { data } = useAccessMe();
  return can(data?.actions, action);
}
