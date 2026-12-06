// DEFERRED: заменить сгенерированным клиентом (npm run codegen-api), когда api отдаст эти операции.
import { baseApi } from '@/shared/api';

/** Проект подразделения из справочника (только чтение, docs/backend/04-contracts.md «directories»). */
export interface Project {
  id: string;
  name: string;
}

export const directoryApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    projectsList: build.query<Project[], void>({
      query: () => '/projects',
      providesTags: [{ type: 'Projects', id: 'LIST' }],
    }),
  }),
});

export const { useProjectsListQuery } = directoryApi;
