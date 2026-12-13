import { metricsApi, type Metric } from '@/shared/api/generated/metrics';

const LIST = { type: 'Metrics', id: 'LIST' } as const;

// A metric write changes what employees answered and what the manager can publish
// (docs/frontend/01-overview.md §5): the review, the team and readiness caches all go stale.
const AFFECTS_REVIEWS = ['Review', 'Team', 'Readiness'] as const;

const providesMetrics = (result: Metric[] | undefined) => [
  LIST,
  ...(result ?? []).map((m) => ({ type: 'Metric' as const, id: m.id })),
];

export const metricApi = metricsApi.enhanceEndpoints({
  endpoints: {
    metricsList: { providesTags: (result) => providesMetrics(result) },
    // What the viewer is assigned by job title (an employee has no `metric.manage`): the same surface.
    metricsAssigned: { providesTags: (result) => providesMetrics(result) },
    metricsSummary: { providesTags: [LIST] },
    metricsGet: { providesTags: (_result, _error, { id }) => [{ type: 'Metric', id }] },

    metricsCreate: { invalidatesTags: [LIST, 'Metric', ...AFFECTS_REVIEWS] },
    metricsUpdate: { invalidatesTags: (_result, _error, { id }) => [LIST, { type: 'Metric', id }, ...AFFECTS_REVIEWS] },
    metricsDelete: { invalidatesTags: (_result, _error, { id }) => [LIST, { type: 'Metric', id }, ...AFFECTS_REVIEWS] },

    // `id` is the metric's here; the criterion calls below name the metric only in the answer (or not at all).
    criteriaCreate: { invalidatesTags: (_result, _error, { id }) => [LIST, { type: 'Metric', id }, ...AFFECTS_REVIEWS] },
    criteriaUpdate: {
      invalidatesTags: (result) => [LIST, ...(result ? [{ type: 'Metric' as const, id: result.metricId }] : []), ...AFFECTS_REVIEWS],
    },
    // 204 without a body: the metric is unknown, so every cached metric is refetched.
    criteriaDelete: { invalidatesTags: [LIST, 'Metric', ...AFFECTS_REVIEWS] },
  },
});

export const {
  useMetricsListQuery,
  useMetricsAssignedQuery,
  useMetricsSummaryQuery,
  useMetricsGetQuery,
  useMetricsCreateMutation,
  useMetricsUpdateMutation,
  useMetricsDeleteMutation,
  useCriteriaCreateMutation,
  useCriteriaUpdateMutation,
  useCriteriaDeleteMutation,
} = metricApi;
