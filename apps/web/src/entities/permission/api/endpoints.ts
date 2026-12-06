import { baseApi } from '@/shared/api';

// DEFERRED: заменить сгенерированным клиентом (npm run codegen-api), когда api отдаст эти операции.
// Hook name = operationId (`accessMe` -> `useAccessMeQuery`) so the swap changes imports only.

/** `GET /access/me`: the server has already expanded role and `is_admin` into actions. */
export interface AccessMe {
  actions: string[];
}

export const permissionApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    accessMe: build.query<AccessMe, void>({
      query: () => '/access/me',
      providesTags: ['Access'],
    }),
  }),
});

export const { useAccessMeQuery } = permissionApi;
