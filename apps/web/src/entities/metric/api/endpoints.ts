// DEFERRED: заменить сгенерированным клиентом (npm run codegen-api), когда api отдаст эти операции.
// Hook names are the operationIds of docs/backend/04-contracts.md §6 (metrics), so the swap
// to the generated client changes imports, not call sites.
import { baseApi } from '@/shared/api';
import { idempotencyHeaders } from '@/shared/api/idempotency';
import type {
  Criterion,
  CriterionInput,
  Metric,
  MetricInput,
  MetricsSummary,
  ResetFlag,
} from '../model/types';

const LIST = { type: 'Metrics', id: 'LIST' } as const;

// A metric write changes what employees answered and what the manager can publish
// (docs/frontend/01-overview.md §5): the review, the team and readiness caches all go stale.
const AFFECTS_REVIEWS = ['Review', 'Team', 'Readiness'] as const;

export const metricApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    metricsList: build.query<Metric[], void>({
      query: () => '/metrics',
      providesTags: (result) => [
        LIST,
        ...(result ?? []).map((m) => ({ type: 'Metric' as const, id: m.id })),
      ],
    }),

    metricsSummary: build.query<MetricsSummary, void>({
      query: () => '/metrics/summary',
      providesTags: [LIST],
    }),

    metricsGet: build.query<Metric, string>({
      query: (id) => `/metrics/${id}`,
      providesTags: (_result, _error, id) => [{ type: 'Metric', id }],
    }),

    metricsCreate: build.mutation<Metric, { body: MetricInput }>({
      query: ({ body }) => ({ url: '/metrics', method: 'POST', body, headers: idempotencyHeaders() }),
      invalidatesTags: [LIST, 'Metric', ...AFFECTS_REVIEWS],
    }),

    metricsUpdate: build.mutation<Metric, { id: string; body: Partial<MetricInput> & { version: number } & ResetFlag }>({
      query: ({ id, body }) => ({ url: `/metrics/${id}`, method: 'PATCH', body }),
      invalidatesTags: (_result, _error, { id }) => [LIST, { type: 'Metric', id }, ...AFFECTS_REVIEWS],
    }),

    metricsDelete: build.mutation<void, { id: string; version: number; confirmReset?: boolean }>({
      query: ({ id, version, confirmReset }) => ({
        url: `/metrics/${id}`,
        method: 'DELETE',
        params: { version, confirmReset },
      }),
      invalidatesTags: (_result, _error, { id }) => [LIST, { type: 'Metric', id }, ...AFFECTS_REVIEWS],
    }),

    /** `id` is the metric's. */
    criteriaCreate: build.mutation<Criterion, { id: string; body: CriterionInput & ResetFlag }>({
      query: ({ id, body }) => ({
        url: `/metrics/${id}/criteria`,
        method: 'POST',
        body,
        headers: idempotencyHeaders(),
      }),
      invalidatesTags: (_result, _error, { id }) => [LIST, { type: 'Metric', id }, ...AFFECTS_REVIEWS],
    }),

    /** `id` is the criterion's; `metricId` only names the cache entry to refresh. */
    criteriaUpdate: build.mutation<
      Criterion,
      { id: string; metricId: string; body: CriterionInput & { version: number } & ResetFlag }
    >({
      query: ({ id, body }) => ({ url: `/criteria/${id}`, method: 'PATCH', body }),
      invalidatesTags: (_result, _error, { metricId }) => [LIST, { type: 'Metric', id: metricId }, ...AFFECTS_REVIEWS],
    }),

    criteriaDelete: build.mutation<void, { id: string; metricId: string; version: number; confirmReset?: boolean }>({
      query: ({ id, version, confirmReset }) => ({
        url: `/criteria/${id}`,
        method: 'DELETE',
        params: { version, confirmReset },
      }),
      invalidatesTags: (_result, _error, { metricId }) => [LIST, { type: 'Metric', id: metricId }, ...AFFECTS_REVIEWS],
    }),

    /**
     * Order changes nothing about scoring, so no review tags. Optimistic and only inside the
     * RTKQ cache (docs/frontend/01-overview.md §5): the row moves at once, rolls back on error.
     */
    criteriaReorder: build.mutation<void, { id: string; body: { ids: string[]; version: number } }>({
      query: ({ id, body }) => ({ url: `/metrics/${id}/criteria/reorder`, method: 'POST', body }),
      async onQueryStarted({ id, body }, { dispatch, queryFulfilled }) {
        const order = new Map(body.ids.map((criterionId, index) => [criterionId, index]));
        const reorder = (metric: Metric) => {
          if (metric.id !== id) return;
          metric.criteria = [...metric.criteria]
            .sort((a, b) => (order.get(a.id) ?? a.position) - (order.get(b.id) ?? b.position))
            .map((c, position) => ({ ...c, position }));
        };
        const patches = [
          dispatch(metricApi.util.updateQueryData('metricsGet', id, reorder)),
          dispatch(metricApi.util.updateQueryData('metricsList', undefined, (list) => void list.forEach(reorder))),
        ];
        try {
          await queryFulfilled;
        } catch {
          for (const patch of patches) patch.undo();
        }
      },
      invalidatesTags: (_result, _error, { id }) => [LIST, { type: 'Metric', id }],
    }),
  }),
});

export const {
  useMetricsListQuery,
  useMetricsSummaryQuery,
  useMetricsGetQuery,
  useMetricsCreateMutation,
  useMetricsUpdateMutation,
  useMetricsDeleteMutation,
  useCriteriaCreateMutation,
  useCriteriaUpdateMutation,
  useCriteriaDeleteMutation,
  useCriteriaReorderMutation,
} = metricApi;
