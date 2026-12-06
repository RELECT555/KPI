import { periodsApi } from '@/shared/api/generated/periods';

/**
 * `periodsReadiness` is the periods module's operation, owned here with its own tag: `Readiness{periodId}` goes stale
 * when a metric, a weight, a job title or a review status changes (docs/frontend/01-overview.md §5).
 * `ready: false` is not an error but an answer: the reason comes in the body (docs/backend/04-contracts.md §6).
 */
export const readinessApi = periodsApi.enhanceEndpoints({
  endpoints: {
    periodsReadiness: {
      providesTags: (_result, _error, { id }) => [{ type: 'Readiness', id }],
    },
  },
});

export const { usePeriodsReadinessQuery } = readinessApi;
