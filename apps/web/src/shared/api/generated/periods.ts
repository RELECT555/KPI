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
    periodsReadiness: build.query<
      PeriodsReadinessApiResponse,
      PeriodsReadinessApiArg
    >({
      query: (queryArg) => ({ url: `/periods/${queryArg.id}/readiness` }),
    }),
    periodsPublish: build.mutation<
      PeriodsPublishApiResponse,
      PeriodsPublishApiArg
    >({
      query: (queryArg) => ({
        url: `/periods/${queryArg.id}/publish`,
        method: 'POST',
        body: queryArg.periodPublishBodyInput,
        headers: {
          'idempotency-key': queryArg['idempotency-key'],
        },
      }),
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
export type PeriodsReadinessApiResponse =
  /** status 200 Default Response */ Readiness;
export type PeriodsReadinessApiArg = {
  id: string;
};
export type PeriodsPublishApiResponse =
  /** status 200 Default Response */ PublishedPeriod;
export type PeriodsPublishApiArg = {
  id: string;
  'idempotency-key': string;
  periodPublishBodyInput: PeriodPublishBodyInput;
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
export type Readiness = {
  ready: boolean;
  reason?:
    | 'no_employees'
    | 'no_metrics'
    | 'metric_title_empty'
    | 'weights_sum'
    | 'employee_without_metrics'
    | 'review_not_reviewed'
    | 'scores_incomplete';
  action?: 'metrics' | 'review';
  employeeId?: string;
  employeeName?: string;
  sum?: number;
};
export type PublishedPeriod = {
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
export type PeriodPublishBodyInput = {
  version: number;
};
export const {
  usePeriodsListQuery,
  usePeriodsCreateMutation,
  usePeriodsCurrentQuery,
  usePeriodsGetQuery,
  usePeriodsReadinessQuery,
  usePeriodsPublishMutation,
} = injectedRtkApi;
