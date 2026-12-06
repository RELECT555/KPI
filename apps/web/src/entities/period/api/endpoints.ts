// DEFERRED: заменить сгенерированным клиентом (npm run codegen-api), когда api отдаст эти операции.
import { baseApi } from '@/shared/api';
import type { Period, PeriodList } from '../model/types';

/**
 * Чтение кварталов. Теги — docs/frontend/01-overview.md §5: `Period{id}` на
 * квартал, `Periods{LIST}` на список. «Текущий» помечен `Period{current}`:
 * публикация инвалидирует `Period` целиком.
 */
export const periodApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    periodsCurrent: build.query<Period, void>({
      query: () => '/periods/current',
      providesTags: (result) => [
        { type: 'Period', id: 'current' },
        ...(result ? [{ type: 'Period' as const, id: result.id }] : []),
      ],
    }),
    periodsList: build.query<PeriodList, void>({
      query: () => '/periods',
      providesTags: [{ type: 'Periods', id: 'LIST' }],
    }),
  }),
});

export const { usePeriodsCurrentQuery, usePeriodsListQuery } = periodApi;
