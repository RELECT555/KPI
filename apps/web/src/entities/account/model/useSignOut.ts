import { useCallback } from 'react';
import { clearToken } from '@/shared/api';
import { useAuthLogoutMutation } from '../api';

/**
 * End the session: tell the server (best effort), drop the token, and reload on
 * /login. The hard navigation is deliberate: it discards the RTKQ cache, so the
 * next person never sees this one's data (docs/frontend/01-overview.md §7).
 */
export function useSignOut() {
  const [logout] = useAuthLogoutMutation();
  return useCallback(async () => {
    try {
      await logout({}).unwrap();
    } catch {
      // The session ends locally whatever the server said.
    }
    clearToken();
    window.location.assign('/login');
  }, [logout]);
}
