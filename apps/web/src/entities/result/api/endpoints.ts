// DEFERRED: заменить сгенерированным клиентом (npm run codegen-api), когда api отдаст эти операции.
import { baseApi } from '@/shared/api';
import type { MyResult } from '../model/types';

/** Итог читается; тег `Results{<periodId>}` сбрасывает `periodsPublish` (docs/frontend/01-overview.md §5). */
export const resultApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    resultsMe: build.query<MyResult, { periodId: string }>({
      query: ({ periodId }) => `/periods/${periodId}/results/me`,
      providesTags: (_result, _error, { periodId }) => [{ type: 'Results', id: periodId }],
    }),
  }),
});

export const { useResultsMeQuery } = resultApi;
