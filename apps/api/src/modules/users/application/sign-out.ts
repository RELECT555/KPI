import type { UserId } from '../../../shared/ids/index.js';
import { ok, type Result } from '../../../shared/result/index.js';
import type { UserRepository } from './ports.js';

// `authLogout` — `self`. A plain sign-out is the client forgetting its token (the
// session JWT is stateless); `everywhere` bumps the epoch, which the auth hook
// compares on every request.
export function makeSignOut(deps: { users: UserRepository }) {
  return async (viewer: UserId, opts: { everywhere: boolean }): Promise<Result<void, never>> => {
    if (opts.everywhere) await deps.users.bumpSessionEpoch(viewer);
    return ok(undefined);
  };
}
