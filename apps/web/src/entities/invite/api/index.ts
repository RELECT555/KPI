import { invitesApi } from '@/shared/api/generated/invites';

const INVITES = { type: 'Invite', id: 'LIST' } as const;

/**
 * Tags — docs/frontend/01-overview.md §5. Pending invites are read as a list; creating or revoking one
 * changes it. `invitesCheck` and `invitesAccept` are the public screen's calls and touch no cache.
 */
export const inviteApi = invitesApi.enhanceEndpoints({
  endpoints: {
    invitesList: { providesTags: [INVITES] },
    invitesCreate: { invalidatesTags: [INVITES] },
    invitesRevoke: { invalidatesTags: [INVITES] },
  },
});

export const {
  useInvitesListQuery,
  useInvitesCreateMutation,
  useInvitesRevokeMutation,
  useInvitesCheckMutation,
  useInvitesAcceptMutation,
} = inviteApi;
export type { InviteInfo, InviteSession, PendingInvite } from '@/shared/api/generated/invites';
