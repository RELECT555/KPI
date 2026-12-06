import type { DepartmentId, UserId } from '../../shared/ids/index.js';

// Extension point `PermissionChecker` (docs/backend/05-access.md §2). Declared
// here, implemented by module `access`, handed to every use-case by the
// composition root: the graph has no edge from other modules to `access`.

/**
 * Who is acting, as a use-case needs to know it. There is NO role here: only
 * `access` reads the role, and use-cases never branch on it (CLAUDE.md, access).
 */
export interface Viewer {
  id: UserId;
  /** `null` only for an administrator outside any department. */
  departmentId: DepartmentId | null;
  isAdmin: boolean;
}

export interface PermissionChecker {
  /** An unknown action is a refusal, never an error. Computed per call, never cached. */
  can(viewer: Viewer, action: string): Promise<boolean>;
}
