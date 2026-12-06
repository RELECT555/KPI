import { useUsersMeQuery } from '../api';

/** The signed-in user's profile (`GET /users/me`). */
export function useMe() {
  return useUsersMeQuery();
}
