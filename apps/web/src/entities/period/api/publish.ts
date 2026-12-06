// DEFERRED: заменить сгенерированным клиентом, когда api отдаст `periodsPublish` и `resultsExport`
// (docs/backend/04-contracts.md §6, publications). `periodsPublish` is excluded from the generator's
// `periods` filter (openapi-config.cts) until then, so the two never define the same endpoint.
import { baseApi } from '@/shared/api';
import { idempotencyHeaders } from '@/shared/api/idempotency';
import type { Period } from '../model/types';

export const periodPublishApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    // Пессимистично: интерфейс ждёт ответа. После публикации период — только чтение, появляются итоги.
    periodsPublish: build.mutation<Period, { periodId: string; version: number }>({
      query: ({ periodId, version }) => ({
        url: `/periods/${periodId}/publish`,
        method: 'POST',
        body: { version },
        headers: idempotencyHeaders(),
      }),
      invalidatesTags: ['Period', 'Periods', 'Results', 'Team', 'Review', 'Readiness', 'Metrics', 'WeightScale'],
    }),

    // Бинарный ответ (text/csv) пишется вручную: генератор его не знает (01-overview §5).
    resultsExport: build.query<string, string>({
      query: (periodId) => ({ url: `/periods/${periodId}/results.csv`, responseHandler: 'text' }),
      keepUnusedDataFor: 0,
    }),
  }),
});

export const { usePeriodsPublishMutation, useLazyResultsExportQuery } = periodPublishApi;
