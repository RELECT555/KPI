import { DEPARTMENT_ID, users } from './fixtures';

// The team of the mock as the board sees it: who is in the department, with what job title, and whether they
// have signed in. Shared by the roster handlers (they change it) and the Azure list (it hides who is in).
// A page reload restores it.

export interface MockMember {
  id: string;
  email: string;
  displayName: string;
  jobTitleId: string | null;
  status: 'active' | 'pending';
  version: number;
  /** The picture kept for the Azure person they were added from; the people of the start were never linked to one. */
  avatar: string | null;
}

export const members: MockMember[] = users
  .filter((u) => u.role === 'employee' && u.departmentId === DEPARTMENT_ID && u.disabled !== true)
  .map((u) => ({ id: u.id, email: u.email, displayName: u.displayName, jobTitleId: u.jobTitleId, status: 'active' as const, version: 1, avatar: null }));

export const isMemberEmail = (email: string): boolean => members.some((m) => m.email === email);
