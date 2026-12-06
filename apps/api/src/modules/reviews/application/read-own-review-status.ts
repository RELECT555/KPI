import type { DepartmentId, PeriodId, UserId } from '../../../shared/ids/index.js';
import type { ReadOwnReviewStatus } from '../ports/index.js';
import type { ReviewRepository } from './ports.js';

/** Port `ReadOwnReviewStatus`: goes through the employee's read, which has no manager column to leak (INV-3). */
export function makeReadOwnReviewStatus(deps: { reviews: ReviewRepository }): ReadOwnReviewStatus {
  return {
    async statusOf(departmentId: DepartmentId, periodId: PeriodId, employeeId: UserId) {
      const record = await deps.reviews.findForEmployee(departmentId, employeeId, { periodId });
      return record ? record.header.status : null;
    },
  };
}
