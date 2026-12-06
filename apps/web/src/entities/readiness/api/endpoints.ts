// DEFERRED: заменить сгенерированным клиентом (npm run codegen-api), когда api отдаст эти операции.
import { baseApi } from '@/shared/api';
import type { Readiness } from '../model/types';

export const readinessApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    // `ready: false` — не ошибка, а ответ: причина приходит в теле (04-contracts §6).
    periodsReadiness: build.query<Readiness, string>({
      query: (periodId) => `/periods/${periodId}/readiness`,
      providesTags: (_result, _error, periodId) => [{ type: 'Readiness', id: periodId }],
    }),
  }),
});

export const { usePeriodsReadinessQuery } = readinessApi;
