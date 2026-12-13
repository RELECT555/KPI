import { ConflictError, NotFoundError, ValidationError } from '../../../shared/errors/index.js';

// docs/backend/04-contracts.md §4, rows `reviews`.

/** No review in the department of the viewer (a foreign one is as unknown as a missing one, INV-1), or the quarter has none yet. */
export class ReviewNotFoundError extends NotFoundError {
  constructor() {
    super('Review not found', {}, 'review.not_found');
  }
}

export class ReviewVersionConflictError extends ConflictError {
  constructor(currentVersion: number) {
    super('The review was changed meanwhile', { currentVersion }, 'review.version_conflict');
  }
}

/** The self-assessment is submitted or reviewed: the employee cannot edit it until the manager returns it. */
export class ReviewSelfLockedError extends ConflictError {
  constructor(status: string) {
    super('The self-assessment can no longer be edited', { status }, 'review.self_locked');
  }
}

export interface MissingAnswer {
  criterionId: string;
  /** Absent when the criterion has no position at all yet. */
  itemId?: string;
}

export class ReviewSelfIncompleteError extends ValidationError {
  constructor(missing: readonly MissingAnswer[]) {
    super('The self-assessment is not complete', { missing: [...missing] }, 'review.self_incomplete');
  }
}

export class ReviewScoresIncompleteError extends ValidationError {
  /** `missing`: ids of the items without a manager score; empty when there is nothing to score at all. */
  constructor(missing: readonly string[]) {
    super('Not every item has a score', { missing: [...missing] }, 'review.scores_incomplete');
  }
}

export class ReviewInvalidStateError extends ConflictError {
  constructor(status: string) {
    super('The transition is not allowed in this status', { status }, 'review.invalid_state');
  }
}

export class ReviewReturnReasonRequiredError extends ValidationError {
  constructor() {
    super('A reason for the return is required', { field: 'reason' }, 'review.return_reason_required');
  }
}

/** A position that cannot be stored: wrong shape for the criterion, a repeated project, an unknown item. */
export class ReviewItemInvalidError extends ValidationError {
  constructor(itemId: string, rule: string) {
    super(`Invalid item: ${rule}`, { itemId, rule }, 'review.item_invalid');
  }
}

/** The criterion is not one of the metrics assigned to this employee. */
export class ReviewCriterionNotAssignedError extends ValidationError {
  constructor(criterionId: string) {
    super('The criterion is not assigned to the employee', { criterionId }, 'review.criterion_not_assigned');
  }
}

/** The chosen metrics are not all in the plan of the quarter, or one is named twice. */
export class ReviewMetricsInvalidError extends ValidationError {
  constructor() {
    super('A metric is not in the plan of this quarter', { field: 'metricIds' }, 'review.metrics_invalid');
  }
}

/** The quarter predates metric plans: an employee's metrics follow the job title until the plan of the quarter is set. */
export class ReviewMetricsNotEditableError extends ConflictError {
  constructor() {
    super('The metrics of this quarter follow the job title; set the plan of the quarter first', {}, 'review.metrics_not_editable');
  }
}

/** INV-8: taking a metric away drops its answers, and any change beyond `draft` sends the review back to it. */
export class ReviewMetricsResetConfirmationError extends ConflictError {
  constructor(affected: { reviews: number; items: number }) {
    super('Changing the metrics resets answers or the review status', { affected }, 'review.metrics_reset_confirmation_required');
  }
}

/** A value outside its range or shape (a score outside 0–100, a comment too long). */
export class InvalidFieldError extends ValidationError {
  constructor(field: string, rule: string) {
    super(`Invalid ${field}: ${rule}`, { field, rule }, 'validation.invalid');
  }
}

/** `reviewsList` of a quarter that is not one of this department (a foreign one is as unknown as a missing one, INV-1). */
export class ReviewPeriodNotFoundError extends NotFoundError {
  constructor() {
    super('Period not found', {}, 'period.not_found');
  }
}
