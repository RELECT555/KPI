import type { SQL } from 'drizzle-orm';
import type { UserId } from '../../shared/ids/index.js';

/**
 * Which department a viewer belongs to, as SQL (docs/architecture/03-modularity.md §3).
 * `users` implements it; the composition root hands it to the repositories of
 * other modules, so their reads are filtered IN the query (INV-1) without
 * knowing the users table. Adapters only: SQL never reaches a use-case.
 */
export interface AccessScope {
  /** A parenthesised subquery of the viewer's department id, for `column = (…)`. */
  viewerDepartment(viewer: UserId): SQL;
}
