// DEFERRED: заменить сгенерированным клиентом (npm run codegen-api), когда api отдаст эти операции.
import { baseApi } from '@/shared/api';
import type { OwnReview, SelfSaveInput } from '../model/types';

/**
 * Теги — docs/frontend/01-overview.md §5. Своя оценка — `Review{<periodId>:me}`; счётчики
 * руководителя — `Team{<periodId>}`. Сохранение и отправка баллов пессимистичные: оптимизма нет,
 * экран ждёт ответа сервера (он же отдаёт новую `version`).
 */
export const reviewApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    reviewsMine: build.query<OwnReview, { periodId: string }>({
      query: ({ periodId }) => `/periods/${periodId}/reviews/me`,
      providesTags: (_result, _error, { periodId }) => [{ type: 'Review', id: `${periodId}:me` }],
    }),
    reviewsSelfSave: build.mutation<OwnReview, { reviewId: string; periodId: string; version: number } & SelfSaveInput>({
      query: ({ reviewId, version, selfComment, items }) => ({
        url: `/reviews/${reviewId}/self`,
        method: 'PATCH',
        body: { version, selfComment, items },
      }),
      invalidatesTags: (_result, _error, { periodId }) => [
        { type: 'Review', id: `${periodId}:me` },
        { type: 'Team', id: periodId },
      ],
    }),
    reviewsSelfSubmit: build.mutation<OwnReview, { reviewId: string; periodId: string; version: number }>({
      query: ({ reviewId, version }) => ({
        url: `/reviews/${reviewId}/self/submit`,
        method: 'POST',
        body: { version },
      }),
      invalidatesTags: (_result, _error, { periodId }) => [
        { type: 'Review', id: `${periodId}:me` },
        { type: 'Team', id: periodId },
      ],
    }),
  }),
});

export const { useReviewsMineQuery, useReviewsSelfSaveMutation, useReviewsSelfSubmitMutation } = reviewApi;
