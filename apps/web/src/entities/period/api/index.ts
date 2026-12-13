import { periodsApi } from '@/shared/api/generated/periods';

/**
 * Tags — docs/frontend/01-overview.md §5: `Period{id}` per quarter, `Periods{LIST}` for the
 * list. «Current» is `Period{current}`: publication invalidates `Period` as a whole.
 * A new quarter recreates the roster and the reviews, so everything that hangs on them goes stale.
 * `periodsReadiness` is tagged in `entities/readiness`.
 */
export const periodApi = periodsApi.enhanceEndpoints({
  endpoints: {
    periodsCurrent: {
      providesTags: (result) => [
        { type: 'Period', id: 'current' },
        ...(result ? [{ type: 'Period' as const, id: result.id }] : []),
      ],
    },
    periodsList: { providesTags: [{ type: 'Periods', id: 'LIST' }] },
    periodsGet: { providesTags: (_result, _error, { id }) => [{ type: 'Period', id }] },
    periodsCreate: { invalidatesTags: ['Periods', 'Period', 'Team', 'Review', 'Readiness'] },
    periodsSyncTeam: { invalidatesTags: ['Team', 'Review', 'Readiness'] },
    periodsGetMetricPlan: { providesTags: (_result, _error, { id }) => [{ type: 'Period', id }] },
    periodsUpdateMetricPlan: { invalidatesTags: (result, _error, { id }) => result ? [{ type: 'Period', id }, 'Periods', 'Review', 'Team', 'Readiness', 'Results'] : [] },
    // Pessimistic: the screen waits for the answer. A published quarter is read-only and its results appear,
    // so everything that hung on the active quarter goes stale.
    periodsPublish: {
      invalidatesTags: ['Period', 'Periods', 'Results', 'Team', 'Review', 'Readiness', 'Metrics', 'WeightScale'],
    },
  },
});

export const {
  usePeriodsCurrentQuery,
  usePeriodsListQuery,
  usePeriodsGetQuery,
  usePeriodsCreateMutation,
  usePeriodsPublishMutation,
  usePeriodsSyncTeamMutation: useSyncPeriodTeamMutation,
  usePeriodsGetMetricPlanQuery: usePeriodMetricPlanQuery,
  usePeriodsUpdateMetricPlanMutation: useUpdatePeriodMetricPlanMutation,
} = periodApi;
