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

// The employee's assigned metrics change and the scores are reset: the team, his review and readiness
// go stale. The answer is the user, not a review, so it names no quarter: whole tags are dropped —
// a job title changes only inside the active quarter, so the cost is one refetch of what is on screen.
const jobTitle = usersApi.enhanceEndpoints({
  endpoints: { usersJobTitleSet: { invalidatesTags: ['Team', 'Review', 'Readiness'] } },
});

export const { useReviewsListQuery } = team;
export const { useUsersJobTitleSetMutation } = jobTitle;
