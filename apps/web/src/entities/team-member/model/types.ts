import type { TeamMember } from '@/shared/api/generated/reviews';

// A row of `reviewsList`: the employee and his review in a quarter. `returned`: `draft` after a
// return for rework — the same status, a different meaning. `scored`/`total`: positions with a
// manager's score of all; `percent` is the server's, `null` — nothing to score.
export type { TeamMember };
export type ReviewStatus = TeamMember['status'];
export type JobTitleRef = TeamMember['jobTitle'];

export type StatusFilter = 'all' | ReviewStatus;

export interface TeamFilters {
  status: StatusFilter;
  q: string;
  /** id должности или `''` — все. */
  jobTitle: string;
}
