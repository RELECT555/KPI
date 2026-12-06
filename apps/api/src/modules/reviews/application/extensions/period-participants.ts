import type { Clock, IdGenerator } from '../../../../platform/clock/index.js';
import type { PeriodParticipantListener } from '../../../../platform/extensions/index.js';
import { brand, type ReviewId } from '../../../../shared/ids/index.js';
import type { ReviewRepository } from '../ports.js';

// Registered with `periods` (docs/architecture/03-modularity.md §4): a new
// quarter gives every participant an empty `draft` review, in the transaction of
// the quarter — a quarter without its reviews never exists.
export function makeReviewsForParticipants(deps: { reviews: ReviewRepository; ids: IdGenerator; clock: Clock }): PeriodParticipantListener {
  return {
    async onParticipantsAddedInTx(tx, period, participants) {
      if (participants.length === 0) return;
      await deps.reviews.withTx(tx).insertEmpty({
        periodId: period.id,
        departmentId: period.departmentId,
        reviews: participants.map((p) => ({ id: brand<ReviewId>(deps.ids.uuid()), employeeId: p.employeeId })),
        now: deps.clock.now(),
      });
    },
  };
}
