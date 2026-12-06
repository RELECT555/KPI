import { accessApi, type MyAccess } from '@/shared/api/generated/access';

// `GET /access/me`: the server has already expanded role and `is_admin` into actions.
export const permissionApi = accessApi.enhanceEndpoints({
  endpoints: { accessMe: { providesTags: ['Access'] } },
});

export const { useAccessMeQuery } = permissionApi;
export type AccessMe = MyAccess;
