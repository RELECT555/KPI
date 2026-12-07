import type { AzurePerson } from '@/shared/api/generated/azure';
import type { RosterMember } from '@/shared/api/generated/users';

/** What is being dragged: a person of the Azure list, or a member already in the team. */
export type DragData = { kind: 'person'; person: AzurePerson } | { kind: 'member'; user: RosterMember };

/** Where it can land: a column of the board (`jobTitleId: null` is «без должности»), or back on the Azure list. */
export type DropData = { kind: 'column'; jobTitleId: string | null } | { kind: 'panel' };

/** What a drop asks the server for. */
export type Move =
  | { type: 'add'; person: AzurePerson; jobTitleId: string | null }
  | { type: 'move'; user: RosterMember; jobTitleId: string }
  | { type: 'remove'; user: RosterMember };

/**
 * The meaning of a drop, or `null` when nothing happens. Rules, from the API:
 * - a person of the list dropped on a column joins the team there (a job title is optional);
 * - a member dropped on another column changes job title; a title cannot be taken away, so «без должности» is no target;
 * - a member dropped on the Azure list leaves the team, but only while pending: one who has signed in cannot be removed.
 */
export function planDrop(drag: DragData | undefined, drop: DropData | undefined): Move | null {
  if (!drag || !drop) return null;
  if (drag.kind === 'person') return drop.kind === 'column' ? { type: 'add', person: drag.person, jobTitleId: drop.jobTitleId } : null;
  if (drop.kind === 'panel') return drag.user.status === 'pending' ? { type: 'remove', user: drag.user } : null;
  if (drop.jobTitleId === null || drop.jobTitleId === drag.user.jobTitleId) return null;
  return { type: 'move', user: drag.user, jobTitleId: drop.jobTitleId };
}
