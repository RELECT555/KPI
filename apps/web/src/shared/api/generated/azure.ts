import { baseApi as api } from '../baseApi';
const injectedRtkApi = api.injectEndpoints({
  endpoints: (build) => ({
    azurePeopleList: build.query<
      AzurePeopleListApiResponse,
      AzurePeopleListApiArg
    >({
      query: (queryArg) => ({
        url: `/azure/people`,
        params: {
          q: queryArg.q,
          limit: queryArg.limit,
          cursor: queryArg.cursor,
        },
      }),
    }),
    azurePeopleSync: build.mutation<
      AzurePeopleSyncApiResponse,
      AzurePeopleSyncApiArg
    >({
      query: (queryArg) => ({
        url: `/azure/people/sync`,
        method: 'POST',
        body: queryArg.azurePeopleSyncBodyInput,
      }),
    }),
  }),
  overrideExisting: false,
});
export { injectedRtkApi as azureApi };
export type AzurePeopleListApiResponse =
  /** status 200 Default Response */ AzurePeoplePage;
export type AzurePeopleListApiArg = {
  q?: string;
  limit?: number;
  cursor?: string;
};
export type AzurePeopleSyncApiResponse =
  /** status 200 Default Response */ AzurePeopleSyncResult;
export type AzurePeopleSyncApiArg = {
  azurePeopleSyncBodyInput: AzurePeopleSyncBodyInput;
};
export type AzurePerson = {
  id: string;
  name: string;
  email: string;
  avatar: string | null;
};
export type AzurePeoplePage = {
  items: AzurePerson[];
  nextCursor: string | null;
};
export type AzurePeopleSyncResult = {
  synced: number;
  ignored: number;
  avatars: number;
};
export type AzurePeopleSyncBodyInput = {
  organization: string;
  pat: string;
};
export const { useAzurePeopleListQuery, useAzurePeopleSyncMutation } =
  injectedRtkApi;
