import type { Readiness } from '@/entities/readiness';
import type { TeamMember } from '@/entities/team-member';

export type NextStep =
  /** The readiness panel speaks: settings to fix, scores to complete, or «publish». */
  | { kind: 'readiness' }
  | { kind: 'review'; member: TeamMember; waiting: number }
  | { kind: 'wait'; waiting: number; received: boolean };

/**
 * The ONE thing the manager does next. Broken settings come first: they block the whole team, and fixing them may reset
 * answers. Then the self-assessments that wait for the manager, then waiting for the team, then publication.
 */
export function nextStep(members: readonly TeamMember[], readiness: Readiness | undefined): NextStep {
  if (members.length === 0 || readiness?.ready || readiness?.action === 'metrics') return { kind: 'readiness' };
  const submitted = members.filter((m) => m.status === 'submitted');
  const [first] = submitted;
  if (first) return { kind: 'review', member: first, waiting: submitted.length };
  const drafts = members.filter((m) => m.status === 'draft').length;
  if (drafts > 0) return { kind: 'wait', waiting: drafts, received: drafts < members.length };
  return { kind: 'readiness' };
}
