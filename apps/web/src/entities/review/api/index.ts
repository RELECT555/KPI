import { reviewsApi } from '@/shared/api/generated/reviews';

/**
 * Tags — docs/frontend/01-overview.md §5. The own review is `Review{<periodId>:me}`; the manager's
 * counters are `Team{<periodId>}`. The period id comes from the ANSWER, so a caller names only the
 * review. Saving and submitting are pessimistic: no optimism, the screen waits for the server
 * (which also hands out the new `version`).
 */
export const reviewApi = reviewsApi.enhanceEndpoints({
  endpoints: {
    reviewsMine: {
      providesTags: (_result, _error, { periodId }) => [{ type: 'Review', id: `${periodId}:me` }],
    },
    reviewsSelfSave: {
      invalidatesTags: (result) =>
        result ? [{ type: 'Review', id: `${result.periodId}:me` }, { type: 'Team', id: result.periodId }] : [],
    },
    reviewsSelfSubmit: {
      invalidatesTags: (result) =>
        result ? [{ type: 'Review', id: `${result.periodId}:me` }, { type: 'Team', id: result.periodId }] : [],
    },
  },
});

export const { useReviewsMineQuery, useReviewsSelfSaveMutation, useReviewsSelfSubmitMutation } = reviewApi;
