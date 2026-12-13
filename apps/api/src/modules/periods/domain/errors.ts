import { ConflictError, NotFoundError, ValidationError } from '../../../shared/errors/index.js';

export class PeriodNotFoundError extends NotFoundError {
  constructor() {
    super('Period not found', {}, 'period.not_found');
  }
}

/** INV-2: a write into a published quarter. */
export class PeriodLockedError extends ConflictError {
  constructor() {
    super('Period is published', {}, 'period.locked');
  }
}

export class PeriodActiveExistsError extends ConflictError {
  constructor() {
    super('The department already has an active period', {}, 'period.active_exists');
  }
}

export class PeriodExistsError extends ConflictError {
  constructor() {
    super('A period for this year and quarter already exists', {}, 'period.exists');
  }
}

export class PeriodInvalidError extends ValidationError {
  constructor(field: 'year' | 'quarter') {
    super('Year or quarter is out of range', { field }, 'period.invalid');
  }
}

export class PeriodAlreadyPublishedError extends ConflictError {
  constructor() {
    super('Period is already published', {}, 'period.already_published');
  }
}

export class PeriodVersionConflictError extends ConflictError {
  constructor(currentVersion: number) {
    super('The period was changed meanwhile', { currentVersion }, 'period.version_conflict');
  }
}

export class PeriodPlanInvalidError extends ValidationError {
  constructor() {
    super('Metric is not in this department catalog', { field: 'metricIds' }, 'period.plan_invalid');
  }
}

export class PeriodPlanResetConfirmationError extends ConflictError {
  constructor(affected: { employees: number; reviews: number; items: number }) {
    super('Changing the plan resets answers or review statuses', { affected }, 'period.plan_reset_confirmation_required');
  }
}
