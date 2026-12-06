import { authApi, type LoginBodyInput, type Session } from '@/shared/api/generated/auth';
import { usersApi, type UserMe } from '@/shared/api/generated/users';

// Generated client + the cache tags the generator does not write (`tag: false`,
// docs/frontend/01-overview.md §5). `usersMe` is the `Me` read surface; `usersUpdate`
// (role, `isAdmin`, deactivation) changes what the viewer can do, so `Me` and `Access` go stale.
export const accountApi = usersApi.enhanceEndpoints({
  endpoints: {
    usersMe: { providesTags: ['Me'] },
    usersUpdate: { invalidatesTags: ['Me', 'Access'] },
  },
});

export const { useUsersMeQuery } = accountApi;
export const { useAuthLogoutMutation, useAuthLoginMutation: useGeneratedAuthLoginMutation } = authApi;

export type AuthLoginRequest = LoginBodyInput;
/** The session. The profile is read separately (`usersMe`), never from this answer. */
export type AuthLoginResponse = Session;
export type { UserMe };
/** The quarter the viewer is in: `active` takes input; `published` is read-only (FE-INV-8). */
export type UserPeriod = NonNullable<UserMe['currentPeriod']>;
