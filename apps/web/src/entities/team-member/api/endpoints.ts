// DEFERRED: заменить сгенерированным клиентом (npm run codegen-api), когда api отдаст эти операции.
// Имена хуков — operationId каталога (docs/backend/04-contracts.md §6): `reviewsList`, `usersJobTitleSet`.
import { baseApi } from '@/shared/api';
import type { JobTitleChange, TeamMember } from '../model/types';

export const teamMemberApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    reviewsList: build.query<TeamMember[], string>({
      query: (periodId) => `/periods/${periodId}/reviews`,
      providesTags: (_result, _error, periodId) => [
        { type: 'Team', id: periodId },
        { type: 'Team', id: 'LIST' },
      ],
    }),

    // У сотрудника меняются назначенные метрики, баллы сброшены: устаревают команда, его оценка и готовность.
    usersJobTitleSet: build.mutation<{ id: string; version: number }, JobTitleChange>({
      query: ({ userId, jobTitleId, version, confirmReset }) => ({
        url: `/users/${userId}/job-title`,
        method: 'PUT',
        body: { jobTitleId, version },
        params: confirmReset ? { confirmReset: true } : undefined,
      }),
      invalidatesTags: (_result, _error, { periodId }) => [
        { type: 'Team', id: periodId },
        'Review',
        { type: 'Readiness', id: periodId },
      ],
    }),
  }),
});

export const { useReviewsListQuery, useUsersJobTitleSetMutation } = teamMemberApi;
