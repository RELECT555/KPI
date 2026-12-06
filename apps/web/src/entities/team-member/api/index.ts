import { reviewsApi } from '@/shared/api/generated/reviews';
import { usersApi } from '@/shared/api/generated/users';

const team = reviewsApi.enhanceEndpoints({
  endpoints: {
    reviewsList: {
      providesTags: (_result, _error, { periodId }) => [
        { type: 'Team', id: periodId },
        { type: 'Team', id: 'LIST' },
      ],
    },
  },
});

const MEMBERS = { type: 'Team', id: 'MEMBERS' } as const;

// The employee's assigned metrics change and the scores are reset: the team, his review and readiness
// go stale. The answer is the user, not a review, so it names no quarter: whole tags are dropped —
// a job title changes only inside the active quarter, so the cost is one refetch of what is on screen.
// The people of the team (`usersList`) read the same tag family: adding or removing a person changes it.
const users = usersApi.enhanceEndpoints({
  endpoints: {
    usersList: { providesTags: [MEMBERS] },
    usersJobTitleSet: { invalidatesTags: ['Team', 'Review', 'Readiness'] },
    // Adding takes the person off the Azure list; both lists, and the readiness of the quarter, are read again.
    teamMemberAdd: { invalidatesTags: ['Team', 'AzurePeople', 'Readiness'] },
    teamMemberRemove: { invalidatesTags: ['Team', 'AzurePeople', 'Readiness', 'Invite'] },
  },
});

export const { useReviewsListQuery } = team;
export const { useUsersJobTitleSetMutation, useUsersListQuery, useTeamMemberAddMutation, useTeamMemberRemoveMutation } = users;
