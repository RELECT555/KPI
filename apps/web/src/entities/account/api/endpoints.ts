import { baseApi } from '@/shared/api';

// DEFERRED: заменить сгенерированным клиентом (npm run codegen-api), когда api отдаст эти операции.
// Hook names = operationId (`authLogin` -> `useAuthLoginMutation`) so the swap changes imports only.

export interface AuthLoginRequest {
  email: string;
  password: string;
}

/** The session. The profile is read separately (`usersMe`), never from this answer. */
export interface AuthLoginResponse {
  token: string;
  expiresAt: string;
}

export interface UserPeriod {
  id: string;
  year: number;
  quarter: 1 | 2 | 3 | 4;
  title: string;
  /** `active` takes input; `published` is read-only (FE-INV-8). */
  status: 'active' | 'published';
  deadline: string;
}

/** `GET /users/me`. `departmentId` is `null` for an administrator outside any department. */
export interface UserMe {
  id: string;
  email: string;
  displayName: string;
  role: 'employee' | 'manager';
  isAdmin: boolean;
  departmentId: string | null;
  department: { id: string; name: string } | null;
  jobTitle: { id: string; name: string } | null;
  currentPeriod: UserPeriod | null;
}

export const accountApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    authLogin: build.mutation<AuthLoginResponse, AuthLoginRequest>({
      query: (body) => ({ url: '/auth/login', method: 'POST', body }),
    }),
    authLogout: build.mutation<void, void>({
      query: () => ({ url: '/auth/logout', method: 'POST' }),
    }),
    usersMe: build.query<UserMe, void>({
      query: () => '/users/me',
      providesTags: ['Me'],
    }),
  }),
});

export const { useAuthLoginMutation, useAuthLogoutMutation, useUsersMeQuery } = accountApi;
