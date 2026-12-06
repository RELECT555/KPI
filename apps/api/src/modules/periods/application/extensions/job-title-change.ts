import type { JobTitleChangeListener } from '../../../../platform/extensions/index.js';
import type { PeriodRepository } from '../ports.js';

const NOTHING = { employees: 0, reviews: 0, items: 0 };

// Extension point `JobTitleChangeListener`: when `users` moves an employee to
// another job title, the participant of the ACTIVE quarter follows it, so the
// metrics assigned by title change with it (02-data-model §5). The quarter row is
// locked first, so the change and a publication take turns (INV-2). With no
// active quarter nothing is touched: the title applies from the next quarter (Q-K15).
// `periods` resets nothing itself; scores are the business of `reviews`.
export function makeJobTitleChangeListener(deps: { periods: PeriodRepository }): JobTitleChangeListener {
  return {
    async previewInTx() {
      return NOTHING;
    },
    async applyInTx(tx, change) {
      const periods = deps.periods.withTx(tx);
      const active = await periods.lockActive(change.departmentId);
      if (active) await periods.setParticipantJobTitle(active.id, change.employeeId, change.toJobTitleId);
      return NOTHING;
    },
  };
}
