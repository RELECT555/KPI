import { resultsApi } from '@/shared/api/generated/results';
import { baseApi } from '@/shared/api';

/**
 * Both reads carry `Results{periodId}`: `periodsPublish` invalidates `Results`, so a published quarter
 * replaces «pending» with the snapshot (docs/frontend/01-overview.md §5).
 */
export const resultApi = resultsApi.enhanceEndpoints({
  endpoints: {
    resultsMe: { providesTags: (_result, _error, { periodId }) => [{ type: 'Results', id: periodId }] },
    resultsTeam: { providesTags: (_result, _error, { periodId }) => [{ type: 'Results', id: periodId }] },
  },
});

/**
 * Hand-written: the answer is `text/csv`, which the generator cannot type (01-overview §5). The body is read as
 * text only when the server says it is CSV; an error envelope stays JSON so `parseApiError` still finds its `code`.
 */
export const resultExportApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    resultsExport: build.query<string, string>({
      query: (periodId) => ({
        url: `/periods/${periodId}/results.csv`,
        responseHandler: async (response) => {
          const type = response.headers.get('content-type') ?? '';
          if (!response.ok || type.includes('json')) return response.json();
          if (!type.startsWith('text/csv')) throw new Error(`results.csv answered ${type || 'without a content type'}`);
          return response.text();
        },
      }),
      keepUnusedDataFor: 0,
    }),
  }),
});

export const { useResultsMeQuery, useResultsTeamQuery } = resultApi;
export const { useLazyResultsExportQuery } = resultExportApi;
