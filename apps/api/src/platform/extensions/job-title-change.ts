import type { DepartmentId, JobTitleId, UserId } from '../../shared/ids/index.js';
import type { Tx } from '../unit-of-work/index.js';
import type { ResetImpact } from './metric-change.js';

// Extension point `JobTitleChangeListener` (docs/architecture/03-modularity.md §4,
// INV-8): `users` changes the job title of an employee and tells everyone
// registered, INSIDE its own transaction. `periods` moves the participant of the
// active quarter to the new title; `reviews` knows which scores that invalidates
// and drops them. Interfaces only, no domain types of other modules.

/** One employee moving from one job title to another, inside one department. */
export interface JobTitleChange {
  departmentId: DepartmentId;
  employeeId: UserId;
  fromJobTitleId: JobTitleId;
  toJobTitleId: JobTitleId;
}

export interface JobTitleChangeListener {
  /** Read-only: what `applyInTx` would reset. All zeros = nothing to confirm. */
  previewInTx(tx: Tx, change: JobTitleChange): Promise<ResetImpact>;
  /**
   * Carries the change out in the transaction of `users`: the ACTIVE quarter of
   * the department only (a published one is immutable, INV-2; with no active
   * quarter the title simply applies from the next one, Q-K15). Returns what it reset.
   */
  applyInTx(tx: Tx, change: JobTitleChange): Promise<ResetImpact>;
}
