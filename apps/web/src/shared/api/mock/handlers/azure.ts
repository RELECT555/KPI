import { fail, ok, withViewer } from '../http';
import { isMemberEmail } from '../roster-state';
import type { MockHandlers } from '../types';

// The people of Azure DevOps in the mock: a cache the sync fills. To see the states in a browser:
//  - an organization `nope` answers `azure.organization_not_found`;
//  - a token `bad` answers `azure.token_rejected`;
//  - a token `down` answers `azure.unavailable`;
//  - any other token loads the directory.
// The token is read and dropped: the mock keeps no more than the real server does.

type Person = { id: string; name: string; email: string; avatar: string | null };

// A coloured disc with the first letter: stands in for the picture the real server keeps. Every other person has none.
const picture = (letter: string, color: string): string =>
  `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" fill="${color}"/><text x="16" y="21" font-size="15" text-anchor="middle" fill="white" font-family="sans-serif">${letter}</text></svg>`)}`;

const DIRECTORY: Person[] = [
  ['Анна Белова', 'anna.belova'],
  ['Борис Волков', 'boris.volkov'],
  ['Вера Громова', 'vera.gromova'],
  ['Глеб Дьячков', 'gleb.dyachkov'],
  ['Дарья Ершова', 'darya.ershova'],
  ['Егор Жданов', 'egor.zhdanov'],
].map(([name, local], i) => ({
  id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
  name: name as string,
  email: `${local}@example.test`,
  avatar: i % 2 === 0 ? picture((name as string).charAt(0), ['#2f6fdd', '#1c8a5b', '#b5651d'][i % 3] as string) : null,
}));

let cache: Person[] = [];

/** A person of the last sync by id, for the roster handlers that add them to a team. */
export const azurePersonOf = (id: string): Person | undefined => cache.find((p) => p.id === id);

export const handlers: MockHandlers = {
  'GET /azure/people': withViewer((_viewer, request) => {
    const url = new URL(request.url);
    const q = (url.searchParams.get('q') ?? '').toLowerCase();
    const limit = Math.min(Number(url.searchParams.get('limit') ?? 50) || 50, 100);
    const offset = Number(url.searchParams.get('cursor') ?? 0) || 0;
    const matching = cache.filter((p) => !isMemberEmail(p.email) && (q === '' || p.name.toLowerCase().includes(q) || p.email.toLowerCase().includes(q)));
    const items = matching.slice(offset, offset + limit);
    return ok({ items, nextCursor: offset + limit < matching.length ? String(offset + limit) : null });
  }, 'team.member.add'),

  'POST /azure/people/sync': withViewer((_viewer, _request, { body }) => {
    const { organization, pat } = (body ?? {}) as { organization?: unknown; pat?: unknown };
    if (typeof organization !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9-]{0,49}$/.test(organization.trim())) {
      return fail(422, 'Validation', 'validation.invalid', { issues: [{ instancePath: '/organization' }] });
    }
    if (typeof pat !== 'string' || pat.trim() === '') return fail(422, 'Validation', 'validation.invalid', { issues: [{ instancePath: '/pat' }] });
    if (organization.trim() === 'nope') return fail(422, 'Validation', 'azure.organization_not_found');
    if (pat === 'bad') return fail(422, 'Validation', 'azure.token_rejected');
    if (pat === 'down') return fail(503, 'Unavailable', 'azure.unavailable');
    cache = DIRECTORY;
    return ok({ synced: DIRECTORY.length, ignored: 0, avatars: DIRECTORY.filter((p) => p.avatar !== null).length });
  }, 'team.member.add'),
};
