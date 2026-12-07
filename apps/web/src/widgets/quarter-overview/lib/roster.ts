import type { ReviewStatus, TeamMember } from '@/entities/team-member';

/** Whose turn it is: the manager's first, then the ones the manager waits for, then the finished. */
const RANK: Record<ReviewStatus, number> = { submitted: 0, draft: 1, reviewed: 2 };

/** The team by what needs the manager: a stable sort, so the server's order holds inside each group. */
export const byAttention = (members: readonly TeamMember[]): TeamMember[] =>
  [...members].sort((a, b) => RANK[a.status] - RANK[b.status]);

/** The stage as a position on the way: 1 — self-assessment, 2 — the manager's review, 3 — done. */
export const stageStep = (status: ReviewStatus): 1 | 2 | 3 => (status === 'draft' ? 1 : status === 'submitted' ? 2 : 3);
