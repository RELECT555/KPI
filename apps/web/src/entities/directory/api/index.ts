import { directoriesApi } from '@/shared/api/generated/directories';

const JOB_TITLES = { type: 'JobTitles', id: 'LIST' } as const;
const WEIGHTS = { type: 'Weights', id: 'LIST' } as const;

/**
 * Tags — docs/frontend/01-overview.md §5. The directories of the department: job titles, projects
 * (read-only here; Azure DevOps ones belong to another package) and the weights ("name — percent", any number).
 */
export const directoryApi = directoriesApi.enhanceEndpoints({
  endpoints: {
    jobTitlesList: { providesTags: [JOB_TITLES] },
    jobTitlesCreate: { invalidatesTags: [JOB_TITLES] },
    // Renaming resets no scores, but metrics and the team show the name.
    jobTitlesUpdate: { invalidatesTags: [JOB_TITLES, 'Metrics', 'Team'] },
    jobTitlesDelete: { invalidatesTags: [JOB_TITLES] },
    projectsList: { providesTags: [{ type: 'Projects', id: 'LIST' }] },
    weightsList: { providesTags: [WEIGHTS] },
    // A weight edit never touches a position that already took it (it keeps its copy): only the list changes.
    weightsCreate: { invalidatesTags: [WEIGHTS] },
    weightsUpdate: { invalidatesTags: [WEIGHTS] },
    weightsDelete: { invalidatesTags: [WEIGHTS] },
  },
});

export const {
  useJobTitlesListQuery,
  useJobTitlesCreateMutation,
  useJobTitlesUpdateMutation,
  useJobTitlesDeleteMutation,
  useProjectsListQuery,
  useWeightsListQuery,
  useWeightsCreateMutation,
  useWeightsUpdateMutation,
  useWeightsDeleteMutation,
} = directoryApi;
