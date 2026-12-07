import { baseApi as api } from '../baseApi';
const injectedRtkApi = api.injectEndpoints({
  endpoints: (build) => ({
    usersMe: build.query<UsersMeApiResponse, UsersMeApiArg>({
      query: () => ({ url: `/users/me` }),
    }),
    usersList: build.query<UsersListApiResponse, UsersListApiArg>({
      query: (queryArg) => ({
        url: `/users`,
        params: {
          role: queryArg.role,
        },
      }),
    }),
    usersCreate: build.mutation<UsersCreateApiResponse, UsersCreateApiArg>({
      query: (queryArg) => ({
        url: `/users`,
        method: 'POST',
        body: queryArg.userCreateBodyInput,
        headers: {
          'idempotency-key': queryArg['idempotency-key'],
        },
      }),
    }),
    usersUpdate: build.mutation<UsersUpdateApiResponse, UsersUpdateApiArg>({
      query: (queryArg) => ({
        url: `/users/${queryArg.id}`,
        method: 'PATCH',
        body: queryArg.userUpdateBodyInput,
      }),
    }),
    usersPasswordReset: build.mutation<
      UsersPasswordResetApiResponse,
      UsersPasswordResetApiArg
    >({
      query: (queryArg) => ({
        url: `/users/${queryArg.id}/password-reset`,
        method: 'POST',
        headers: {
          'idempotency-key': queryArg['idempotency-key'],
        },
      }),
    }),
    usersJobTitleSet: build.mutation<
      UsersJobTitleSetApiResponse,
      UsersJobTitleSetApiArg
    >({
      query: (queryArg) => ({
        url: `/users/${queryArg.id}/job-title`,
        method: 'PUT',
        body: queryArg.userJobTitleBodyInput,
        params: {
          confirmReset: queryArg.confirmReset,
        },
      }),
    }),
    teamMemberAdd: build.mutation<
      TeamMemberAddApiResponse,
      TeamMemberAddApiArg
    >({
      query: (queryArg) => ({
        url: `/team/members`,
        method: 'POST',
        body: queryArg.teamMemberAddBodyInput,
        headers: {
          'idempotency-key': queryArg['idempotency-key'],
        },
      }),
    }),
    teamMemberRemove: build.mutation<
      TeamMemberRemoveApiResponse,
      TeamMemberRemoveApiArg
    >({
      query: (queryArg) => ({
        url: `/team/members/${queryArg.id}`,
        method: 'DELETE',
      }),
    }),
  }),
  overrideExisting: false,
});
export { injectedRtkApi as usersApi };
export type UsersMeApiResponse = /** status 200 Default Response */ UserMe;
export type UsersMeApiArg = void;
export type UsersListApiResponse =
  /** status 200 Default Response */ RosterMemberList;
export type UsersListApiArg = {
  role?: 'employee' | 'manager';
};
export type UsersCreateApiResponse =
  /** status 201 Default Response */ UserCreated;
export type UsersCreateApiArg = {
  'idempotency-key': string;
  userCreateBodyInput: UserCreateBodyInput;
};
export type UsersUpdateApiResponse = /** status 200 Default Response */ User;
export type UsersUpdateApiArg = {
  id: string;
  userUpdateBodyInput: UserUpdateBodyInput;
};
export type UsersPasswordResetApiResponse =
  /** status 200 Default Response */ PasswordReset;
export type UsersPasswordResetApiArg = {
  id: string;
  'idempotency-key': string;
};
export type UsersJobTitleSetApiResponse =
  /** status 200 Default Response */ User;
export type UsersJobTitleSetApiArg = {
  confirmReset?: 'true' | 'false';
  id: string;
  userJobTitleBodyInput: UserJobTitleBodyInput;
};
export type TeamMemberAddApiResponse = /** status 201 Default Response */ User;
export type TeamMemberAddApiArg = {
  'idempotency-key': string;
  teamMemberAddBodyInput: TeamMemberAddBodyInput;
};
export type TeamMemberRemoveApiResponse = unknown;
export type TeamMemberRemoveApiArg = {
  id: string;
};
export type UserMe = {
  id: string;
  email: string;
  displayName: string;
  role: 'employee' | 'manager';
  isAdmin: boolean;
  departmentId: string | null;
  department: {
    id: string;
    name: string;
  } | null;
  jobTitle: {
    id: string;
    name: string;
  } | null;
  currentPeriod: {
    id: string;
    year: number;
    quarter: 1 | 2 | 3 | 4;
    title: string;
    status: 'active' | 'published';
    deadline: string;
  } | null;
};
export type RosterMember = {
  id: string;
  email: string;
  displayName: string;
  role: 'employee' | 'manager';
  isAdmin: boolean;
  departmentId: string | null;
  jobTitleId: string | null;
  status: 'active' | 'pending' | 'deactivated';
  version: number;
  avatar: string | null;
};
export type RosterMemberList = RosterMember[];
export type User = {
  id: string;
  email: string;
  displayName: string;
  role: 'employee' | 'manager';
  isAdmin: boolean;
  departmentId: string | null;
  jobTitleId: string | null;
  status: 'active' | 'pending' | 'deactivated';
  version: number;
};
export type UserCreated = {
  user: User;
  oneTimePassword: string | null;
};
export type UserCreateBodyInput = {
  email: string;
  displayName: string;
  role: 'employee' | 'manager';
  isAdmin?: boolean;
  departmentId: string | null;
  jobTitleId?: string | null;
};
export type UserUpdateBodyInput = {
  version: number;
  displayName?: string;
  role?: 'employee' | 'manager';
  isAdmin?: boolean;
  departmentId?: string | null;
  jobTitleId?: string | null;
  deactivated?: boolean;
};
export type PasswordReset = {
  oneTimePassword: string | null;
};
export type UserJobTitleBodyInput = {
  jobTitleId: string;
  version: number;
};
export type TeamMemberAddBodyInput = {
  azurePersonId: string;
  role: 'employee' | 'manager';
  jobTitleId?: string;
  departmentId?: string;
};
export const {
  useUsersMeQuery,
  useUsersListQuery,
  useUsersCreateMutation,
  useUsersUpdateMutation,
  useUsersPasswordResetMutation,
  useUsersJobTitleSetMutation,
  useTeamMemberAddMutation,
  useTeamMemberRemoveMutation,
} = injectedRtkApi;
