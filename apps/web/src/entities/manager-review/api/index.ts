import { skipToken } from '@reduxjs/toolkit/query';
import { reviewsApi, type ManagerReview, type Review } from '@/shared/api/generated/reviews';

/** `Review{periodId:employeeId}` — the key of docs/frontend/01-overview.md §5. */
export const reviewTag = (r: Pick<ManagerReview, 'periodId' | 'employeeId'>) =>
  ({ type: 'Review', id: `${r.periodId}:${r.employeeId}` }) as const;

/** The server answers `GET /reviews/:id` with the full DTO to a scorer and the own DTO (no manager data) to an employee. */
export const isManagerReview = (review: Review): review is ManagerReview => 'employeeId' in review;

// The manager sees status and counters in the list, and publication readiness depends on statuses.
const afterTransition = (result: ManagerReview | undefined) =>
  result
    ? [reviewTag(result), { type: 'Team' as const, id: result.periodId }, { type: 'Readiness' as const, id: result.periodId }]
    : [];

export const managerReviewApi = reviewsApi.enhanceEndpoints({
  endpoints: {
    reviewsGet: {
      providesTags: (result) =>
        result ? (isManagerReview(result) ? [reviewTag(result)] : [{ type: 'Review', id: `${result.periodId}:me` }]) : [],
    },
    // A draft of scores: the status stays, but progress and percent in the team list go stale.
    reviewsScoresSave: {
      invalidatesTags: (result) => (result ? [reviewTag(result), { type: 'Team', id: result.periodId }] : []),
    },
    // The set of metrics changes what the sheet, the team list and the readiness show; a status may move back to draft.
    reviewsMetricsSet: { invalidatesTags: (result) => afterTransition(result) },
    reviewsFinish: { invalidatesTags: (result) => afterTransition(result) },
    reviewsReturn: { invalidatesTags: (result) => afterTransition(result) },
  },
});

export const { useReviewsScoresSaveMutation, useReviewsFinishMutation, useReviewsReturnMutation, useReviewsMetricsSetMutation } = managerReviewApi;

type GetArg = Parameters<typeof managerReviewApi.useReviewsGetQuery>[0];
type GetOptions = Parameters<typeof managerReviewApi.useReviewsGetQuery>[1];

/**
 * `reviewsGet` as the scorer's screen reads it. The endpoint is typed as the union of both DTOs;
 * this screen only ever shows the manager one, so anything else counts as «no data».
 */
export function useReviewsGetQuery(arg: GetArg | typeof skipToken, options?: Omit<NonNullable<GetOptions>, 'selectFromResult'>) {
  return managerReviewApi.useReviewsGetQuery(arg, {
    ...options,
    selectFromResult: (result) => ({
      ...result,
      data: result.data && isManagerReview(result.data) ? result.data : undefined,
    }),
  });
}
