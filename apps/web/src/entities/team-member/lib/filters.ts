import type { StatusFilter, TeamFilters, TeamMember } from '../model/types';

const STATUSES: readonly StatusFilter[] = ['all', 'draft', 'submitted', 'reviewed'];

/** `?status=` from the URL: anything unknown is «all». */
export const parseStatus = (value: string | null): StatusFilter =>
  (STATUSES as readonly (string | null)[]).includes(value) ? (value as StatusFilter) : 'all';

export function filterMembers(members: readonly TeamMember[], filters: TeamFilters): TeamMember[] {
  const query = filters.q.trim().toLocaleLowerCase();
  return members.filter(
    (m) =>
      (filters.status === 'all' || m.status === filters.status) &&
      (filters.jobTitle === '' || m.jobTitle.id === filters.jobTitle) &&
      (query === '' || m.displayName.toLocaleLowerCase().includes(query)),
  );
}

/** Job titles present in the team, for the filter; the order of first appearance. */
export function jobTitlesOf(members: readonly TeamMember[]) {
  const seen = new Map<string, string>();
  for (const m of members) if (!seen.has(m.jobTitle.id)) seen.set(m.jobTitle.id, m.jobTitle.name);
  return [...seen].map(([id, name]) => ({ id, name }));
}

/** How many reviews are in each status: the counters on the filter. */
export function countByStatus(members: readonly TeamMember[]): Record<StatusFilter, number> {
  const counts: Record<StatusFilter, number> = { all: members.length, draft: 0, submitted: 0, reviewed: 0 };
  for (const m of members) counts[m.status] += 1;
  return counts;
}

/** Up to two capital letters for an avatar: "Ирина Соколова" -> "ИС". */
export function initialsOf(displayName: string): string {
  return displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join('');
}
