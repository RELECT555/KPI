// DEFERRED: заменить сгенерированным клиентом (npm run codegen-api), когда api отдаст эти операции.
// Имена хуков — operationId каталога (docs/backend/04-contracts.md §6, periods и publications).
// Чтение «текущего» и списка — в endpoints.ts; здесь чтение по id, создание, публикация, выгрузка.
import { baseApi } from '@/shared/api';
import { idempotencyHeaders } from '@/shared/api/idempotency';
import type { CreatePeriodInput, Period } from '../model/types';

export const periodManageApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    periodsGet: build.query<Period, string>({
      query: (id) => `/periods/${id}`,
      providesTags: (_result, _error, id) => [{ type: 'Period', id }],
    }),

    // Новый квартал пересоздаёт состав и оценки: устаревает всё, что от них зависит (01-overview §5).
    periodsCreate: build.mutation<Period, CreatePeriodInput>({
      query: (body) => ({ url: '/periods', method: 'POST', body, headers: idempotencyHeaders() }),
      invalidatesTags: ['Periods', 'Period', 'Team', 'Review', 'Readiness'],
    }),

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

export const { usePeriodsGetQuery, usePeriodsCreateMutation, usePeriodsPublishMutation, useLazyResultsExportQuery } =
  periodManageApi;
