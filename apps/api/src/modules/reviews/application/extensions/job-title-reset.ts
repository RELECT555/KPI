import type { Clock } from '../../../../platform/clock/index.js';
import type { JobTitleChangeListener } from '../../../../platform/extensions/index.js';
import type { ReadPeriods } from '../../../periods/ports/index.js';
import type { ReviewRepository } from '../ports.js';

// The `reviews` half of `JobTitleChangeListener` (INV-8, business logic §8): a
// new job title means another set of metrics, so the manager's scores of the
// employee in the ACTIVE quarter go and the review returns to `draft`. The
// comments and the employee's own answers stay. With no active quarter the
// title just applies from the next one (Q-K15): nothing to reset here.

const ZERO = { employees: 0, reviews: 0, items: 0 };

export function makeJobTitleReset(deps: { reviews: ReviewRepository; periods: ReadPeriods; clock: Clock }): JobTitleChangeListener {
  return {
    async previewInTx(tx, change) {
      const period = await deps.periods.current(change.departmentId);
      if (!period || period.status !== 'active') return ZERO;
      return deps.reviews.withTx(tx).previewScoreReset(change.departmentId, period.id, change.employeeId);
    },
    async applyInTx(tx, change) {
      const period = await deps.periods.current(change.departmentId);
      if (!period || period.status !== 'active') return ZERO;
      return deps.reviews.withTx(tx).applyScoreReset(change.departmentId, period.id, change.employeeId, deps.clock.now());
    },
  };
}
