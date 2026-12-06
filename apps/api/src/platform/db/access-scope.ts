import { eq, sql, type AnyColumn, type SQL } from 'drizzle-orm';
import type { DepartmentId } from '../../shared/ids/index.js';

// INV-1 in SQL (docs/backend/05-access.md §5): every read for a viewer is
// filtered by the department IN the query, never over a fetched page. Adapters
// only — SQL never reaches a use-case. A `Viewer` fits `DepartmentScope`, and so
// does the `{ departmentId }` an administrator picked explicitly (04-contracts §7).
export interface DepartmentScope {
  /** `null` = a viewer outside any department. */
  departmentId: DepartmentId | null;
}

/** `column = <department>`, or a predicate that matches nothing when there is none. */
export function departmentFilter(column: AnyColumn, scope: DepartmentScope): SQL {
  return scope.departmentId === null ? sql`false` : eq(column, scope.departmentId);
}
