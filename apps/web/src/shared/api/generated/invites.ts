import { baseApi as api } from '../baseApi';
const injectedRtkApi = api.injectEndpoints({
  endpoints: (build) => ({
    invitesList: build.query<InvitesListApiResponse, InvitesListApiArg>({
      query: (queryArg) => ({
        url: `/invites`,
        params: {
          departmentId: queryArg.departmentId,
        },
      }),
    }),
    invitesCreate: build.mutation<
      InvitesCreateApiResponse,
      InvitesCreateApiArg
    >({
      query: (queryArg) => ({
        url: `/invites`,
        method: 'POST',
        body: queryArg.createInviteBodyInput,
        headers: {
          'idempotency-key': queryArg['idempotency-key'],
        },
      }),
    }),
    invitesRevoke: build.mutation<
      InvitesRevokeApiResponse,
      InvitesRevokeApiArg
    >({
      query: (queryArg) => ({
        url: `/invites/${queryArg.id}`,
        method: 'DELETE',
      }),
    }),
    invitesCheck: build.mutation<InvitesCheckApiResponse, InvitesCheckApiArg>({
      query: (queryArg) => ({
        url: `/auth/invite/check`,
        method: 'POST',
        body: queryArg.checkInviteBodyInput,
      }),
    }),
    invitesAccept: build.mutation<
      InvitesAcceptApiResponse,
      InvitesAcceptApiArg
    >({
      query: (queryArg) => ({
        url: `/auth/invite/accept`,
        method: 'POST',
        body: queryArg.acceptInviteBodyInput,
      }),
    }),
  }),
  overrideExisting: false,
});
export { injectedRtkApi as invitesApi };
export type InvitesListApiResponse =
  /** status 200 Default Response */ PendingInviteList;
export type InvitesListApiArg = {
  departmentId?: string;
};
export type InvitesCreateApiResponse =
  /** status 201 Default Response */ CreatedInvite;
export type InvitesCreateApiArg = {
  'idempotency-key': string;
  createInviteBodyInput: CreateInviteBodyInput;
};
export type InvitesRevokeApiResponse = unknown;
export type InvitesRevokeApiArg = {
  id: string;
};
export type InvitesCheckApiResponse =
  /** status 200 Default Response */ InviteInfo;
export type InvitesCheckApiArg = {
  checkInviteBodyInput: CheckInviteBodyInput;
};
export type InvitesAcceptApiResponse =
  /** status 200 Default Response */ InviteSession;
export type InvitesAcceptApiArg = {
  acceptInviteBodyInput: AcceptInviteBodyInput;
};
export type PendingInvite = {
  id: string;
  userId: string;
  email: string;
  displayName: string;
  createdByName: string | null;
  createdAt: string;
  expiresAt: string;
  token: string | null;
};
export type PendingInviteList = PendingInvite[];
export type CreatedInvite = {
  id: string;
  token: string;
  expiresAt: string;
};
export type CreateInviteBodyInput = {
  userId: string;
};
export type InviteInfo = {
  email: string;
  displayName: string;
  expiresAt: string;
};
export type CheckInviteBodyInput = {
  token: string;
};
export type InviteSession = {
  token: string;
  expiresAt: string;
};
export type AcceptInviteBodyInput = {
  token: string;
  password: string;
};
export const {
  useInvitesListQuery,
  useInvitesCreateMutation,
  useInvitesRevokeMutation,
  useInvitesCheckMutation,
  useInvitesAcceptMutation,
} = injectedRtkApi;
