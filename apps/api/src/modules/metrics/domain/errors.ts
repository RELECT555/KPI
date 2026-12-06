import { ConflictError, NotFoundError, ValidationError } from '../../../shared/errors/index.js';

export class MetricNotFoundError extends NotFoundError {
  constructor() {
    super('Metric not found', {}, 'metric.not_found');
  }
}

export class MetricVersionConflictError extends ConflictError {
  constructor(currentVersion: number) {
    super('The metric was changed meanwhile', { currentVersion }, 'metric.version_conflict');
  }
}

/** INV-8: the change would reset answers; nothing is written until the manager confirms. */
export class ResetConfirmationRequiredError extends ConflictError {
  constructor(metricId: string, affected: { employees: number; reviews: number; items: number }) {
    super('The change resets answers; confirm it with confirmReset', { metricId, affected }, 'metric.reset_confirmation_required');
  }
}

/** The job title is not one of this department (a foreign title is as unknown as a missing one, INV-1). */
export class MetricJobTitleUnknownError extends ValidationError {
  constructor() {
    super('Job title is not from the department', { field: 'jobTitleIds' }, 'metric.job_title_unknown');
  }
}

export class CriterionNotFoundError extends NotFoundError {
  constructor() {
    super('Criterion not found', {}, 'criterion.not_found');
  }
}

export class CriterionVersionConflictError extends ConflictError {
  constructor(currentVersion: number) {
    super('The criterion was changed meanwhile', { currentVersion }, 'criterion.version_conflict');
  }
}

export class CriterionProjectNotFoundError extends ValidationError {
  constructor() {
    super('Project is not from the department', { field: 'projectId' }, 'criterion.project_not_found');
  }
}

/** Shape and range rules of §4.4; `field` and `rule` say which one. */
export class InvalidFieldError extends ValidationError {
  constructor(field: string, rule: string) {
    super(`Invalid ${field}: ${rule}`, { field, rule }, 'validation.invalid');
  }
}
