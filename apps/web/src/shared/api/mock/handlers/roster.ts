import { DEPARTMENT_ID } from '../fixtures';
import { fail, ok, withViewer } from '../http';
import { members, type MockMember } from '../roster-state';
import type { MockHandlers } from '../types';
import { azurePersonOf } from './azure';

// The team board of the mock: the people of the department, add / change job title / remove.
// To see the states in a browser:
//  - a member who has "signed in" (the three from the start) asks for a yes before a job title changes (it would reset scores);
//  - a member added here is pending (no sign-in until Microsoft sign-in exists): he can be removed; one who has signed in cannot be.

const dto = (m: MockMember) => ({
  id: m.id,
  email: m.email,
  displayName: m.displayName,
  role: 'employee' as const,
  isAdmin: false,
  departmentId: DEPARTMENT_ID,
  jobTitleId: m.jobTitleId,
  status: m.status,
  version: m.version,
});

// Only the list carries the picture; the writes answer the account alone, as the real server does.
const rosterEntry = (m: MockMember) => ({ ...dto(m), avatar: m.avatar });

export const handlers: MockHandlers = {
  'GET /users': withViewer((_viewer, _request, { query }) => {
    const role = query.get('role');
    return ok(role === 'manager' ? [] : members.map(rosterEntry));
  }),

  'POST /team/members': withViewer((_viewer, _request, { body }) => {
    const { azurePersonId, jobTitleId } = (body ?? {}) as { azurePersonId?: unknown; jobTitleId?: unknown };
    const person = typeof azurePersonId === 'string' ? azurePersonOf(azurePersonId) : undefined;
    // «Does not exist» and «not yours» look the same (INV-1).
    if (!person) return fail(404, 'NotFound', 'not_found');
    if (members.some((m) => m.email === person.email)) return fail(409, 'Conflict', 'user.email_taken');
    const created: MockMember = {
      id: crypto.randomUUID(),
      email: person.email,
      displayName: person.name,
      jobTitleId: typeof jobTitleId === 'string' ? jobTitleId : null,
      status: 'pending',
      version: 1,
      avatar: person.avatar,
    };
    members.push(created);
    return ok(dto(created), 201);
  }, 'team.member.add'),

  'PUT /users/:id/job-title': withViewer((_viewer, _request, { params, query, body }) => {
    const member = members.find((m) => m.id === params['id']);
    if (!member) return fail(404, 'NotFound', 'not_found');
    const { jobTitleId, version } = (body ?? {}) as { jobTitleId?: unknown; version?: unknown };
    if (typeof jobTitleId !== 'string') return fail(422, 'Validation', 'validation.invalid');
    if (version !== member.version) return fail(409, 'Conflict', 'user.version_conflict', { currentVersion: member.version });
    if (member.jobTitleId === jobTitleId) return ok(dto(member));
    if (member.status === 'active' && query.get('confirmReset') !== 'true') {
      return fail(409, 'Conflict', 'user.reset_confirmation_required', { affected: { reviews: 1, items: 3 } });
    }
    member.jobTitleId = jobTitleId;
    member.version += 1;
    return ok(dto(member));
  }, 'user.job_title.change'),

  'DELETE /team/members/:id': withViewer((_viewer, _request, { params }) => {
    const at = members.findIndex((m) => m.id === params['id']);
    if (at < 0) return fail(404, 'NotFound', 'not_found');
    if (members[at]?.status !== 'pending') return fail(409, 'Conflict', 'team_member.in_use');
    members.splice(at, 1);
    return { status: 204 };
  }, 'team.member.remove'),
};
