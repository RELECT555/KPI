import { ConflictError, NotFoundError } from '../../../shared/errors/index.js';
import type { NotReady } from './readiness.js';

// docs/backend/04-contracts.md §4, rows `publications` and `period.not_ready`.

/** No quarter in the department of the viewer: a foreign one is as unknown as a missing one (INV-1). Same code as `periods` uses. */
export class PublicationPeriodNotFoundError extends NotFoundError {
  constructor() {
    super('Period not found', {}, 'period.not_found');
  }
}

/** The viewer is not a participant of the quarter, or the quarter is not theirs to ask about (INV-1). */
export class ResultsNotFoundError extends NotFoundError {
  constructor() {
    super('Results not found', {}, 'results.not_found');
  }
}

/** Publication refused: the first thing found by `checkReadiness`, as `meta` (04-contracts §5). */
export class PeriodNotReadyError extends ConflictError {
  constructor(reason: NotReady) {
    super('The period is not ready to be published', { ...reason }, 'period.not_ready');
  }
}
