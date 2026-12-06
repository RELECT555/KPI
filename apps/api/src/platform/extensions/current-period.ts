import type { DepartmentId } from '../../shared/ids/index.js';

// Extension point `CurrentPeriodReader`: `users` shows the current period in the
// profile (`usersMe`) but `periods` sits ABOVE it in the graph. `periods`
// implements it in phase 5; until then nobody is registered.

export interface CurrentPeriod {
  id: string;
  year: number;
  quarter: 1 | 2 | 3 | 4;
  title: string;
  status: 'active' | 'published';
  /** Calendar date, `YYYY-MM-DD`. */
  deadline: string;
}

export interface CurrentPeriodReader {
  /** The active period, else the latest published one; `null` = no periods yet. */
  forDepartment(departmentId: DepartmentId): Promise<CurrentPeriod | null>;
}
