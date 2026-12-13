import { baseApi as api } from '../baseApi';
const injectedRtkApi = api.injectEndpoints({
  endpoints: (build) => ({
    jobTitlesList: build.query<JobTitlesListApiResponse, JobTitlesListApiArg>({
      query: (queryArg) => ({
        url: `/job-titles`,
        params: {
          departmentId: queryArg.departmentId,
        },
      }),
    }),
    jobTitlesCreate: build.mutation<
      JobTitlesCreateApiResponse,
      JobTitlesCreateApiArg
    >({
      query: (queryArg) => ({
        url: `/job-titles`,
        method: 'POST',
        body: queryArg.jobTitleCreateBodyInput,
        headers: {
          'idempotency-key': queryArg['idempotency-key'],
        },
      }),
    }),
    jobTitlesUpdate: build.mutation<
      JobTitlesUpdateApiResponse,
      JobTitlesUpdateApiArg
    >({
      query: (queryArg) => ({
        url: `/job-titles/${queryArg.id}`,
        method: 'PATCH',
        body: queryArg.jobTitleUpdateBodyInput,
      }),
    }),
    jobTitlesDelete: build.mutation<
      JobTitlesDeleteApiResponse,
      JobTitlesDeleteApiArg
    >({
      query: (queryArg) => ({
        url: `/job-titles/${queryArg.id}`,
        method: 'DELETE',
        params: {
          version: queryArg.version,
        },
      }),
    }),
    projectsList: build.query<ProjectsListApiResponse, ProjectsListApiArg>({
      query: (queryArg) => ({
        url: `/projects`,
        params: {
          departmentId: queryArg.departmentId,
        },
      }),
    }),
    weightsList: build.query<WeightsListApiResponse, WeightsListApiArg>({
      query: (queryArg) => ({
        url: `/weights`,
        params: {
          departmentId: queryArg.departmentId,
        },
      }),
    }),
    weightsCreate: build.mutation<
      WeightsCreateApiResponse,
      WeightsCreateApiArg
    >({
      query: (queryArg) => ({
        url: `/weights`,
        method: 'POST',
        body: queryArg.weightCreateBodyInput,
        headers: {
          'idempotency-key': queryArg['idempotency-key'],
        },
      }),
    }),
    weightsUpdate: build.mutation<
      WeightsUpdateApiResponse,
      WeightsUpdateApiArg
    >({
      query: (queryArg) => ({
        url: `/weights/${queryArg.id}`,
        method: 'PATCH',
        body: queryArg.weightUpdateBodyInput,
      }),
    }),
    weightsDelete: build.mutation<
      WeightsDeleteApiResponse,
      WeightsDeleteApiArg
    >({
      query: (queryArg) => ({
        url: `/weights/${queryArg.id}`,
        method: 'DELETE',
        params: {
          version: queryArg.version,
        },
      }),
    }),
    projectsAttach: build.mutation<
      ProjectsAttachApiResponse,
      ProjectsAttachApiArg
    >({
      query: (queryArg) => ({
        url: `/projects/attach`,
        method: 'POST',
        body: queryArg.projectsAttachBodyInput,
        headers: {
          'idempotency-key': queryArg['idempotency-key'],
        },
      }),
    }),
    projectsDetach: build.mutation<
      ProjectsDetachApiResponse,
      ProjectsDetachApiArg
    >({
      query: (queryArg) => ({
        url: `/projects/${queryArg.id}`,
        method: 'DELETE',
      }),
    }),
  }),
  overrideExisting: false,
});
export { injectedRtkApi as directoriesApi };
export type JobTitlesListApiResponse =
  /** status 200 Default Response */ JobTitleList;
export type JobTitlesListApiArg = {
  departmentId?: string;
};
export type JobTitlesCreateApiResponse =
  /** status 201 Default Response */ JobTitle;
export type JobTitlesCreateApiArg = {
  'idempotency-key': string;
  jobTitleCreateBodyInput: JobTitleCreateBodyInput;
};
export type JobTitlesUpdateApiResponse =
  /** status 200 Default Response */ JobTitle;
export type JobTitlesUpdateApiArg = {
  id: string;
  jobTitleUpdateBodyInput: JobTitleUpdateBodyInput;
};
export type JobTitlesDeleteApiResponse = unknown;
export type JobTitlesDeleteApiArg = {
  version: number;
  id: string;
};
export type ProjectsListApiResponse =
  /** status 200 Default Response */ ProjectList;
export type ProjectsListApiArg = {
  departmentId?: string;
};
export type WeightsListApiResponse =
  /** status 200 Default Response */ WeightList;
export type WeightsListApiArg = {
  departmentId?: string;
};
export type WeightsCreateApiResponse =
  /** status 201 Default Response */ Weight;
export type WeightsCreateApiArg = {
  'idempotency-key': string;
  weightCreateBodyInput: WeightCreateBodyInput;
};
export type WeightsUpdateApiResponse =
  /** status 200 Default Response */ Weight;
export type WeightsUpdateApiArg = {
  id: string;
  weightUpdateBodyInput: WeightUpdateBodyInput;
};
export type WeightsDeleteApiResponse = unknown;
export type WeightsDeleteApiArg = {
  version: number;
  id: string;
};
export type ProjectsAttachApiResponse =
  /** status 200 Default Response */ ProjectList;
export type ProjectsAttachApiArg = {
  'idempotency-key': string;
  projectsAttachBodyInput: ProjectsAttachBodyInput;
};
export type ProjectsDetachApiResponse = unknown;
export type ProjectsDetachApiArg = {
  id: string;
};
export type JobTitle = {
  id: string;
  departmentId: string;
  name: string;
  version: number;
};
export type JobTitleList = JobTitle[];
export type JobTitleCreateBodyInput = {
  name: string;
  departmentId?: string;
};
export type JobTitleUpdateBodyInput = {
  name: string;
  version: number;
};
export type Project = {
  id: string;
  departmentId: string;
  name: string;
  color: string;
  externalId: string | null;
};
export type ProjectList = Project[];
export type Weight = {
  id: string;
  departmentId: string;
  name: string;
  percent: number;
  version: number;
};
export type WeightList = Weight[];
export type WeightCreateBodyInput = {
  name: string;
  percent: number;
  departmentId?: string;
};
export type WeightUpdateBodyInput = {
  name: string;
  percent: number;
  version: number;
};
export type ProjectsAttachBodyInput = {
  azureProjectIds: string[];
  departmentId?: string;
};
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
  useProjectsAttachMutation,
  useProjectsDetachMutation,
} = injectedRtkApi;
