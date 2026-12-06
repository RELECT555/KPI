import { periodsApi } from '@/shared/api/generated/periods';

/**
 * Tags — docs/frontend/01-overview.md §5: `Period{id}` per quarter, `Periods{LIST}` for the
 * list. «Current» is `Period{current}`: publication invalidates `Period` as a whole.
 * A new quarter recreates the roster and the reviews, so everything that hangs on them goes stale.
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
  },
});

export const { usePeriodsCurrentQuery, usePeriodsListQuery, usePeriodsGetQuery, usePeriodsCreateMutation } = periodApi;
