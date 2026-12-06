import { baseApi as api } from '../baseApi';
const injectedRtkApi = api.injectEndpoints({
  endpoints: (build) => ({
    accessMe: build.query<AccessMeApiResponse, AccessMeApiArg>({
      query: () => ({ url: `/access/me` }),
    }),
  }),
  overrideExisting: false,
});
export { injectedRtkApi as accessApi };
export type AccessMeApiResponse = /** status 200 Default Response */ MyAccess;
export type AccessMeApiArg = void;
export type MyAccess = {
  actions: string[];
};
export const { useAccessMeQuery } = injectedRtkApi;
