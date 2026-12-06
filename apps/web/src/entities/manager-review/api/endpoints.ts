// DEFERRED: заменить сгенерированным клиентом (npm run codegen-api), когда api отдаст эти операции.
// Имена хуков — operationId каталога (docs/backend/04-contracts.md §6, reviews).
import { baseApi } from '@/shared/api';
import type { ManagerReview, ReturnInput, ScoresPatch, VersionedReview } from '../model/types';

/** `Review{periodId:employeeId}` — ключ из docs/frontend/01-overview.md §5. */
export const reviewTag = (r: Pick<ManagerReview, 'periodId' | 'employeeId'>) =>
  ({ type: 'Review', id: `${r.periodId}:${r.employeeId}` }) as const;

// Статус и счётчики видит руководитель в списке, а готовность публикации зависит от статусов.
const afterTransition = (result: ManagerReview | undefined) =>
  result
    ? [reviewTag(result), { type: 'Team' as const, id: result.periodId }, { type: 'Readiness' as const, id: result.periodId }]
    : [];

export const managerReviewApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    reviewsGet: build.query<ManagerReview, string>({
      query: (reviewId) => `/reviews/${reviewId}`,
      providesTags: (result) => (result ? [reviewTag(result)] : []),
    }),

    // Черновик баллов: статус не меняется, но прогресс и процент в списке команды устаревают.
    reviewsScoresSave: build.mutation<ManagerReview, ScoresPatch>({
      query: ({ reviewId, ...body }) => ({ url: `/reviews/${reviewId}/scores`, method: 'PATCH', body }),
      invalidatesTags: (result) =>
        result ? [reviewTag(result), { type: 'Team' as const, id: result.periodId }] : [],
    }),

    reviewsFinish: build.mutation<ManagerReview, VersionedReview>({
      query: ({ reviewId, version }) => ({ url: `/reviews/${reviewId}/finish`, method: 'POST', body: { version } }),
      invalidatesTags: (result) => afterTransition(result),
    }),

    reviewsReturn: build.mutation<ManagerReview, ReturnInput>({
      query: ({ reviewId, version, reason }) => ({
        url: `/reviews/${reviewId}/return`,
        method: 'POST',
        body: { version, reason },
      }),
      invalidatesTags: (result) => afterTransition(result),
    }),
  }),
});

export const {
  useReviewsGetQuery,
  useReviewsScoresSaveMutation,
  useReviewsFinishMutation,
  useReviewsReturnMutation,
} = managerReviewApi;
