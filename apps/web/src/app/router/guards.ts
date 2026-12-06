import { redirect, type LoaderFunctionArgs } from 'react-router-dom';
import { getToken } from '@/shared/api';
import { accountApi } from '@/entities/account';
import { canInLoader, permissionApi } from '@/entities/permission';
import { store } from '../store';

// Orchestration only (FE-INV-3): guards gate NAVIGATION. They never own data -
// components read through RTKQ hooks, so the cache and its tags stay the single
// path to server state. A guard REDIRECTS; it does not draw a denial page,
// which would still reveal the section's chrome and structure.

/** Where a signed-out visitor is sent: sign-in, remembering the page they wanted. */
export function loginRedirectTarget(wanted: URL): string {
  const path = `${wanted.pathname}${wanted.search}`;
  return path === '/' ? '/login' : `/login?next=${encodeURIComponent(path)}`;
}

/**
 * Presence check only. Token VALIDITY is the server's answer, delivered as a 401
 * and handled once in `baseQuery`: decoding the token here to check expiry would
 * duplicate a decision the server owns.
 */
export function authLoader({ request }: LoaderFunctionArgs) {
  return getToken() ? null : redirect(loginRedirectTarget(new URL(request.url)));
}

/** A signed-in visitor has no business on /login. */
export function loginLoader() {
  return getToken() ? redirect('/') : null;
}

/** Reads a query result for a loader and releases the subscription. A failed lookup is `undefined`. */
async function read<T>(query: { unwrap: () => Promise<T>; unsubscribe: () => void }): Promise<T | undefined> {
  try {
    return await query.unwrap();
  } catch {
    return undefined;
  } finally {
    query.unsubscribe();
  }
}

/**
 * Section guard: the route opens only if the viewer may do `action`. A failed
 * lookup is NOT permitted - never "let the components sort it out". The server
 * checks every request regardless; this is convenience.
 */
export function requireAction(action: string) {
  return async ({ request }: LoaderFunctionArgs) => {
    if (!getToken()) return redirect(loginRedirectTarget(new URL(request.url)));
    const me = await read(store.dispatch(permissionApi.endpoints.accessMe.initiate()));
    return canInLoader(me, action) ? null : redirect('/');
  };
}

/**
 * A moved page: the old address keeps working (bookmarks, links in old messages) and carries the
 * search params along, so `/metrics?metric=<id>` still opens that metric in its new place.
 */
export function movedTarget(path: string, wanted: URL): string {
  return `${path}${wanted.search}`;
}

export function redirectTo(path: string) {
  return ({ request }: LoaderFunctionArgs) => redirect(movedTarget(path, new URL(request.url)));
}

/**
 * `/`: the quarter overview belongs to people in a department. Someone outside
 * any department (an administrator) has no quarter, so they land on the
 * directories. Decided by `departmentId`, not by role.
 */
export async function overviewLoader({ request }: LoaderFunctionArgs) {
  if (!getToken()) return redirect(loginRedirectTarget(new URL(request.url)));
  const me = await read(store.dispatch(accountApi.endpoints.usersMe.initiate()));
  if (me && me.departmentId === null) {
    const access = await read(store.dispatch(permissionApi.endpoints.accessMe.initiate()));
    if (canInLoader(access, 'directory.manage')) return redirect('/admin/directories');
  }
  return null;
}
