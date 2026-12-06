import { ActionForbiddenError, type PermissionChecker, type Viewer } from '../../../platform/extensions/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import { err, ok, type Result } from '../../../shared/result/index.js';
import type { AzurePersonListItem } from '../domain/azure-person.js';
import { TEAM_MEMBER_ADD } from './extensions/actions.js';
import type { AzurePeopleRepository } from './ports.js';

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;

// `azurePeopleList` — `team.member.add`: the picker of "who can still be added".
// Who is hidden (linked, or with the e-mail of a user anywhere) is decided in the
// repository's one SQL, so that a hidden person is not in the page at all (INV-1).
export function makeListAzurePeople(deps: { people: AzurePeopleRepository; checker: PermissionChecker }) {
  return async (
    viewer: Viewer,
    q: { search?: string; limit?: number; cursor?: string },
  ): Promise<Result<{ items: AzurePersonListItem[]; nextCursor: string | null }, DomainError>> => {
    if (!(await deps.checker.can(viewer, TEAM_MEMBER_ADD))) return err(new ActionForbiddenError(TEAM_MEMBER_ADD));
    const search = q.search?.trim() ?? '';
    const limit = Math.min(Math.max(Math.trunc(q.limit ?? DEFAULT_LIMIT), 1), MAX_LIMIT);
    return ok(await deps.people.listAddable({ search: search === '' ? null : search, limit, cursor: q.cursor ?? null }));
  };
}
