import type { DepartmentId, JobTitleId, PeriodId, UserId } from '../../shared/ids/index.js';
import type { Tx } from '../unit-of-work/index.js';

// Extension point `PeriodParticipantListener` (docs/architecture/03-modularity.md §4):
// `periods` creates a quarter with its participants and tells everyone
// registered, INSIDE its own transaction; `reviews` (phase 6) gives each
// participant an empty review there. `periods` does not know who listens.
// Nobody is registered until `reviews` exists.

export interface NewPeriodParticipant {
  employeeId: UserId;
  /** The job title in this quarter (its metrics are assigned by it). */
  jobTitleId: JobTitleId;
}

export interface PeriodParticipantListener {
  onParticipantsAddedInTx(
    tx: Tx,
    period: { id: PeriodId; departmentId: DepartmentId },
    participants: readonly NewPeriodParticipant[],
  ): Promise<void>;
}
