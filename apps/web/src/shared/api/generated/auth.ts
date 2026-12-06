import { baseApi as api } from '../baseApi';
const injectedRtkApi = api.injectEndpoints({
  endpoints: (build) => ({
    authProviders: build.query<AuthProvidersApiResponse, AuthProvidersApiArg>({
      query: () => ({ url: `/auth/providers` }),
    }),
    authLogin: build.mutation<AuthLoginApiResponse, AuthLoginApiArg>({
      query: (queryArg) => ({
        url: `/auth/login`,
        method: 'POST',
        body: queryArg.loginBodyInput,
      }),
    }),
    authLogout: build.mutation<AuthLogoutApiResponse, AuthLogoutApiArg>({
      query: (queryArg) => ({
        url: `/auth/logout`,
        method: 'POST',
        params: {
          all: queryArg.all,
        },
      }),
    }),
  }),
  overrideExisting: false,
});
export { injectedRtkApi as authApi };
export type AuthProvidersApiResponse =
  /** status 200 Default Response */ AuthProviders;
export type AuthProvidersApiArg = void;
export type AuthLoginApiResponse = /** status 200 Default Response */ Session;
export type AuthLoginApiArg = {
  loginBodyInput: LoginBodyInput;
};
export type AuthLogoutApiResponse = unknown;
export type AuthLogoutApiArg = {
  all?: 'true' | 'false';
};
export type AuthProviders = string[];
export type Session = {
  token: string;
  expiresAt: string;
};
export type LoginBodyInput = {
  email: string;
  password: string;
};
export const {
  useAuthProvidersQuery,
  useAuthLoginMutation,
  useAuthLogoutMutation,
} = injectedRtkApi;
