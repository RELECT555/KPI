import { baseApi as api } from '../baseApi';
const injectedRtkApi = api.injectEndpoints({
  endpoints: (build) => ({
    periodsList: build.query<PeriodsListApiResponse, PeriodsListApiArg>({
      query: () => ({ url: `/periods` }),
    }),
    periodsCreate: build.mutation<
      PeriodsCreateApiResponse,
      PeriodsCreateApiArg
    >({
      query: (queryArg) => ({
        url: `/periods`,
        method: 'POST',
        body: queryArg.periodCreateBodyInput,
        headers: {
          'idempotency-key': queryArg['idempotency-key'],
        },
      }),
    }),
    periodsCurrent: build.query<
      PeriodsCurrentApiResponse,
      PeriodsCurrentApiArg
    >({
      query: () => ({ url: `/periods/current` }),
    }),
    periodsGet: build.query<PeriodsGetApiResponse, PeriodsGetApiArg>({
      query: (queryArg) => ({ url: `/periods/${queryArg.id}` }),
    }),
  }),
  overrideExisting: false,
});
export { injectedRtkApi as periodsApi };
export type PeriodsListApiResponse =
  /** status 200 Default Response */ PeriodList;
export type PeriodsListApiArg = void;
export type PeriodsCreateApiResponse =
  /** status 201 Default Response */ Period;
export type PeriodsCreateApiArg = {
  'idempotency-key': string;
  periodCreateBodyInput: PeriodCreateBodyInput;
};
export type PeriodsCurrentApiResponse =
  /** status 200 Default Response */ Period;
export type PeriodsCurrentApiArg = void;
export type PeriodsGetApiResponse = /** status 200 Default Response */ Period;
export type PeriodsGetApiArg = {
  id: string;
};
export type Period = {
  id: string;
  departmentId: string;
  year: number;
  quarter: number;
  title: string;
  startsOn: string;
  endsOn: string;
  deadlineOn: string;
  status: 'active' | 'published';
  publishedAt: string | null;
  version: number;
};
export type PeriodList = Period[];
export type PeriodCreateBodyInput = {
  year: number;
  quarter: number;
};
export const {
  usePeriodsListQuery,
  usePeriodsCreateMutation,
  usePeriodsCurrentQuery,
  usePeriodsGetQuery,
} = injectedRtkApi;
