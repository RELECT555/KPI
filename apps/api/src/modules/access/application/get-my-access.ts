import type { UserId } from '../../../shared/ids/index.js';
import { ok, type Result } from '../../../shared/result/index.js';
import { actionsOf, type AccessDeps } from './permission-checker.js';

export interface MyAccess {
  actions: string[];
}

// `accessMe` — `self`. The server has already unfolded role and `is_admin` into
// actions: the client never branches on a role (05-access §1).
export function makeGetMyAccess(deps: AccessDeps) {
  return async (viewer: UserId): Promise<Result<MyAccess, never>> => ok({ actions: (await actionsOf(deps, viewer)) ?? [] });
}
