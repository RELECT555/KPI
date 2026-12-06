import { baseApi as api } from '../baseApi';
const injectedRtkApi = api.injectEndpoints({
  endpoints: (build) => ({
    departmentsMe: build.query<DepartmentsMeApiResponse, DepartmentsMeApiArg>({
      query: () => ({ url: `/departments/me` }),
    }),
    departmentsList: build.query<
      DepartmentsListApiResponse,
      DepartmentsListApiArg
    >({
      query: () => ({ url: `/departments` }),
    }),
    departmentsCreate: build.mutation<
      DepartmentsCreateApiResponse,
      DepartmentsCreateApiArg
    >({
      query: (queryArg) => ({
        url: `/departments`,
        method: 'POST',
        body: queryArg.departmentCreateBodyInput,
        headers: {
          'idempotency-key': queryArg['idempotency-key'],
        },
      }),
    }),
    departmentsUpdate: build.mutation<
      DepartmentsUpdateApiResponse,
      DepartmentsUpdateApiArg
    >({
      query: (queryArg) => ({
        url: `/departments/${queryArg.id}`,
        method: 'PATCH',
        body: queryArg.departmentUpdateBodyInput,
      }),
    }),
  }),
  overrideExisting: false,
});
export { injectedRtkApi as departmentsApi };
export type DepartmentsMeApiResponse =
  /** status 200 Default Response */ Department;
export type DepartmentsMeApiArg = void;
export type DepartmentsListApiResponse =
  /** status 200 Default Response */ DepartmentList;
export type DepartmentsListApiArg = void;
export type DepartmentsCreateApiResponse =
  /** status 201 Default Response */ Department;
export type DepartmentsCreateApiArg = {
  'idempotency-key': string;
  departmentCreateBodyInput: DepartmentCreateBodyInput;
};
export type DepartmentsUpdateApiResponse =
  /** status 200 Default Response */ Department;
export type DepartmentsUpdateApiArg = {
  id: string;
  departmentUpdateBodyInput: DepartmentUpdateBodyInput;
};
export type Department = {
  id: string;
  name: string;
  version: number;
};
export type DepartmentList = Department[];
export type DepartmentCreateBodyInput = {
  name: string;
};
export type DepartmentUpdateBodyInput = {
  name: string;
  version: number;
};
export const {
  useDepartmentsMeQuery,
  useDepartmentsListQuery,
  useDepartmentsCreateMutation,
  useDepartmentsUpdateMutation,
} = injectedRtkApi;
