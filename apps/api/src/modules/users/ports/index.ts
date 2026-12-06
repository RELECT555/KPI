import type { DepartmentId, UserId } from '../../../shared/ids/index.js';

// Public surface of `users` for modules that list it in `deps`
// (docs/architecture/module-graph.json). Narrow, named by need.

/** The row of a user as `access` needs it to answer "what may they do". */
export interface ViewerAccount {
  id: UserId;
  /** Read by `access` ONLY: no use-case branches on it (05-access §1). */
  role: 'employee' | 'manager';
  isAdmin: boolean;
  /** `null` only for an administrator outside any department. */
  departmentId: DepartmentId | null;
  deactivated: boolean;
}

/**
 * The fresh row of the caller, read on every request: rights are computed from
 * it and never cached beyond the request (05-access §1). `null` = unknown user.
 */
export interface ReadViewerAccount {
  find(id: UserId): Promise<ViewerAccount | null>;
}
