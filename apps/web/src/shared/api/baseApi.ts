import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQueryWithReauth } from './baseQuery';

/**
 * The ONE root api (FE-INV-2). Every endpoint in the app — generated or
 * hand-written — is injected into this instance. A second `createApi` means a
 * second cache with its own tag namespace: invalidation silently stops
 * crossing between them.
 *
 * `tagTypes` is the whole cache-coherence contract in one list, one tag per
 * read surface (docs/frontend/01-overview.md §5). A tag not listed here is
 * silently ignored. Lists carry a key (`Metrics{departmentId}`, …).
 */
export const baseApi = createApi({
  reducerPath: 'api',
  baseQuery: baseQueryWithReauth,
  refetchOnReconnect: true,
  tagTypes: [
    'Me',
    'Access',
    'Department',
    'Projects',
    'JobTitles',
    'WeightScale',
    'Metrics',
    'Metric',
    'Periods',
    'Period',
    'Team',
    'Review',
    'Results',
    'Readiness',
    'AzurePeople',
  ],
  endpoints: () => ({}),
});
