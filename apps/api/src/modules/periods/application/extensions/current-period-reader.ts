import type { CurrentPeriodReader } from '../../../../platform/extensions/index.js';
import type { PeriodRepository } from '../ports.js';

// Extension point `CurrentPeriodReader`: `users` shows the quarter in `usersMe`
// without depending on `periods`. The same rule as `periodsCurrent` — the active
// quarter, else the latest published one.
export function makeCurrentPeriodReader(deps: { periods: PeriodRepository }): CurrentPeriodReader {
  return {
    async forDepartment(departmentId) {
      const period = await deps.periods.currentInDepartment(departmentId);
      if (!period) return null;
      return {
        id: period.id,
        year: period.year,
        quarter: period.quarter,
        title: period.title,
        status: period.status,
        deadline: period.deadlineOn,
      };
    },
  };
}
