import type { AccessMe } from '../api';

/**
 * THE rule, once, as a pure function (docs/frontend/01-overview.md §6): the
 * hook, the component and the router guard all call it, so a loader outside
 * React can never disagree with a button inside it.
 *
 * - Unknown (still loading, failed) -> `false`: an affordance appears late,
 *   never early.
 * - The server already expanded `is_admin` into every action, so there is no
 *   admin branch here and no role anywhere (FE-INV-5).
 */
export function can(actions: readonly string[] | undefined, action: string): boolean {
  return !!actions && actions.includes(action);
}

/** For router loaders: the same rule over the `/access/me` payload. */
export function canInLoader(me: Pick<AccessMe, 'actions'> | undefined, action: string): boolean {
  return can(me?.actions, action);
}
