import { departmentsApi } from '@/shared/api/generated/departments';

/** Departments are read for the administrator's choice of where a new person goes. */
export const departmentApi = departmentsApi.enhanceEndpoints({
  endpoints: { departmentsList: { providesTags: [{ type: 'Department', id: 'LIST' }] } },
});

export const { useDepartmentsListQuery } = departmentApi;
