// DEFERRED: заменить сгенерированным клиентом (npm run codegen-api), когда api отдаст эти операции.
// Hook names are the operationIds of docs/backend/04-contracts.md §6 (directories). The Azure
// operations (`azureProjects*`, `projectsAttach`, `projectsDetach`) belong to another package.
import { baseApi } from '@/shared/api';
import { idempotencyHeaders } from '@/shared/api/idempotency';
import type { JobTitle, Project, WeightScale } from '../model/types';

const JOB_TITLES = { type: 'JobTitles', id: 'LIST' } as const;

export const directoryApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    jobTitlesList: build.query<JobTitle[], void>({
      query: () => '/job-titles',
      providesTags: [JOB_TITLES],
    }),

    jobTitlesCreate: build.mutation<JobTitle, { body: { name: string } }>({
      query: ({ body }) => ({ url: '/job-titles', method: 'POST', body, headers: idempotencyHeaders() }),
      invalidatesTags: [JOB_TITLES],
    }),

    /** Renaming resets no scores, but metrics and the team show the name. */
    jobTitlesUpdate: build.mutation<JobTitle, { id: string; body: { name: string; version: number } }>({
      query: ({ id, body }) => ({ url: `/job-titles/${id}`, method: 'PATCH', body }),
      invalidatesTags: [JOB_TITLES, 'Metrics', 'Team'],
    }),

    jobTitlesDelete: build.mutation<void, { id: string; version: number }>({
      query: ({ id, version }) => ({ url: `/job-titles/${id}`, method: 'DELETE', params: { version } }),
      invalidatesTags: [JOB_TITLES],
    }),

    projectsList: build.query<Project[], void>({
      query: () => '/projects',
      providesTags: [{ type: 'Projects', id: 'LIST' }],
    }),

    weightScaleGet: build.query<WeightScale, void>({
      query: () => '/weight-scale',
      providesTags: ['WeightScale'],
    }),

    weightScaleSet: build.mutation<WeightScale, { body: { s: number; m: number; l: number; version: number } }>({
      query: ({ body }) => ({ url: '/weight-scale', method: 'PUT', body }),
      invalidatesTags: ['WeightScale', 'Metrics', 'Readiness'],
    }),
  }),
});

export const {
  useJobTitlesListQuery,
  useJobTitlesCreateMutation,
  useJobTitlesUpdateMutation,
  useJobTitlesDeleteMutation,
  useProjectsListQuery,
  useWeightScaleGetQuery,
  useWeightScaleSetMutation,
} = directoryApi;
