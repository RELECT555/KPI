import { directoriesApi } from '@/shared/api/generated/directories';

const JOB_TITLES = { type: 'JobTitles', id: 'LIST' } as const;

/**
 * Tags — docs/frontend/01-overview.md §5. The directories of the department: job titles, projects
 * (read-only here; Azure DevOps ones belong to another package) and the S/M/L weight scale.
 */
export const directoryApi = directoriesApi.enhanceEndpoints({
  endpoints: {
    jobTitlesList: { providesTags: [JOB_TITLES] },
    jobTitlesCreate: { invalidatesTags: [JOB_TITLES] },
    // Renaming resets no scores, but metrics and the team show the name.
    jobTitlesUpdate: { invalidatesTags: [JOB_TITLES, 'Metrics', 'Team'] },
    jobTitlesDelete: { invalidatesTags: [JOB_TITLES] },
    projectsList: { providesTags: [{ type: 'Projects', id: 'LIST' }] },
    weightScaleGet: { providesTags: ['WeightScale'] },
    weightScaleSet: { invalidatesTags: ['WeightScale', 'Metrics', 'Readiness'] },
  },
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
