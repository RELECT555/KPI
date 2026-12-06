import { baseApi as api } from '../baseApi';
const injectedRtkApi = api.injectEndpoints({
  endpoints: (build) => ({
    metricsList: build.query<MetricsListApiResponse, MetricsListApiArg>({
      query: () => ({ url: `/metrics` }),
    }),
    metricsCreate: build.mutation<
      MetricsCreateApiResponse,
      MetricsCreateApiArg
    >({
      query: (queryArg) => ({
        url: `/metrics`,
        method: 'POST',
        body: queryArg.metricCreateBodyInput,
        headers: {
          'idempotency-key': queryArg['idempotency-key'],
        },
      }),
    }),
    metricsAssigned: build.query<
      MetricsAssignedApiResponse,
      MetricsAssignedApiArg
    >({
      query: () => ({ url: `/metrics/assigned` }),
    }),
    metricsSummary: build.query<
      MetricsSummaryApiResponse,
      MetricsSummaryApiArg
    >({
      query: () => ({ url: `/metrics/summary` }),
    }),
    metricsGet: build.query<MetricsGetApiResponse, MetricsGetApiArg>({
      query: (queryArg) => ({ url: `/metrics/${queryArg.id}` }),
    }),
    metricsUpdate: build.mutation<
      MetricsUpdateApiResponse,
      MetricsUpdateApiArg
    >({
      query: (queryArg) => ({
        url: `/metrics/${queryArg.id}`,
        method: 'PATCH',
        body: queryArg.metricUpdateBodyInput,
      }),
    }),
    metricsDelete: build.mutation<
      MetricsDeleteApiResponse,
      MetricsDeleteApiArg
    >({
      query: (queryArg) => ({
        url: `/metrics/${queryArg.id}`,
        method: 'DELETE',
        params: {
          version: queryArg.version,
          confirmReset: queryArg.confirmReset,
        },
      }),
    }),
    criteriaCreate: build.mutation<
      CriteriaCreateApiResponse,
      CriteriaCreateApiArg
    >({
      query: (queryArg) => ({
        url: `/metrics/${queryArg.id}/criteria`,
        method: 'POST',
        body: queryArg.criterionCreateBodyInput,
        headers: {
          'idempotency-key': queryArg['idempotency-key'],
        },
      }),
    }),
    criteriaUpdate: build.mutation<
      CriteriaUpdateApiResponse,
      CriteriaUpdateApiArg
    >({
      query: (queryArg) => ({
        url: `/criteria/${queryArg.id}`,
        method: 'PATCH',
        body: queryArg.criterionUpdateBodyInput,
      }),
    }),
    criteriaDelete: build.mutation<
      CriteriaDeleteApiResponse,
      CriteriaDeleteApiArg
    >({
      query: (queryArg) => ({
        url: `/criteria/${queryArg.id}`,
        method: 'DELETE',
        params: {
          version: queryArg.version,
          confirmReset: queryArg.confirmReset,
        },
      }),
    }),
    criteriaReorder: build.mutation<
      CriteriaReorderApiResponse,
      CriteriaReorderApiArg
    >({
      query: (queryArg) => ({
        url: `/metrics/${queryArg.id}/criteria/reorder`,
        method: 'POST',
        body: queryArg.criteriaReorderBodyInput,
      }),
    }),
  }),
  overrideExisting: false,
});
export { injectedRtkApi as metricsApi };
export type MetricsListApiResponse =
  /** status 200 Default Response */ MetricList;
export type MetricsListApiArg = void;
export type MetricsCreateApiResponse =
  /** status 201 Default Response */ Metric;
export type MetricsCreateApiArg = {
  'idempotency-key': string;
  metricCreateBodyInput: MetricCreateBodyInput;
};
export type MetricsAssignedApiResponse =
  /** status 200 Default Response */ MetricList;
export type MetricsAssignedApiArg = void;
export type MetricsSummaryApiResponse =
  /** status 200 Default Response */ MetricsSummary;
export type MetricsSummaryApiArg = void;
export type MetricsGetApiResponse = /** status 200 Default Response */ Metric;
export type MetricsGetApiArg = {
  id: string;
};
export type MetricsUpdateApiResponse =
  /** status 200 Default Response */ Metric;
export type MetricsUpdateApiArg = {
  id: string;
  metricUpdateBodyInput: MetricUpdateBodyInput;
};
export type MetricsDeleteApiResponse = unknown;
export type MetricsDeleteApiArg = {
  version: number;
  confirmReset?: 'true' | 'false';
  id: string;
};
export type CriteriaCreateApiResponse =
  /** status 201 Default Response */ Criterion;
export type CriteriaCreateApiArg = {
  id: string;
  'idempotency-key': string;
  criterionCreateBodyInput: CriterionCreateBodyInput;
};
export type CriteriaUpdateApiResponse =
  /** status 200 Default Response */ Criterion;
export type CriteriaUpdateApiArg = {
  id: string;
  criterionUpdateBodyInput: CriterionUpdateBodyInput;
};
export type CriteriaDeleteApiResponse = unknown;
export type CriteriaDeleteApiArg = {
  version: number;
  confirmReset?: 'true' | 'false';
  id: string;
};
export type CriteriaReorderApiResponse =
  /** status 200 Default Response */ Metric;
export type CriteriaReorderApiArg = {
  id: string;
  criteriaReorderBodyInput: CriteriaReorderBodyInput;
};
export type Criterion = {
  id: string;
  metricId: string;
  kind: 'fixed' | 'manual';
  title: string;
  description: string;
  position: number;
  weight: number | null;
  source: ('free' | 'projects') | null;
  weights: {
    s: number;
    m: number;
    l: number;
  } | null;
  projectId: string | null;
  version: number;
};
export type Metric = {
  id: string;
  departmentId: string;
  title: string;
  description: string;
  jobTitleIds: string[];
  criteria: Criterion[];
  version: number;
};
export type MetricList = Metric[];
export type MetricCreateBodyInput = {
  title: string;
  description?: string;
  jobTitleIds?: string[];
};
export type MetricsSummary = {
  fixedCount: number;
  manualCount: number;
  fixedWeightTotal: number;
  remaining: number;
  excess: number;
  status: 'distributed' | 'remaining' | 'exceeded' | 'not_required';
};
export type MetricUpdateBodyInput = {
  version: number;
  title?: string;
  description?: string;
  jobTitleIds?: string[];
  confirmReset?: boolean;
};
export type CriterionCreateBodyInput =
  | {
      kind: 'fixed';
      title: string;
      description?: string;
      weight: number;
      projectId?: string | null;
      confirmReset?: boolean;
    }
  | {
      kind: 'manual';
      title: string;
      description?: string;
      source: 'free' | 'projects';
      confirmReset?: boolean;
    };
export type CriterionUpdateBodyInput = {
  version: number;
  title?: string;
  description?: string;
  kind?: 'fixed' | 'manual';
  weight?: number;
  source?: 'free' | 'projects';
  projectId?: string | null;
  confirmReset?: boolean;
};
export type CriteriaReorderBodyInput = {
  ids: string[];
  version: number;
};
export const {
  useMetricsListQuery,
  useMetricsCreateMutation,
  useMetricsAssignedQuery,
  useMetricsSummaryQuery,
  useMetricsGetQuery,
  useMetricsUpdateMutation,
  useMetricsDeleteMutation,
  useCriteriaCreateMutation,
  useCriteriaUpdateMutation,
  useCriteriaDeleteMutation,
  useCriteriaReorderMutation,
} = injectedRtkApi;
