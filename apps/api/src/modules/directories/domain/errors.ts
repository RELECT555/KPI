import { ConflictError, NotFoundError, ValidationError } from '../../../shared/errors/index.js';

export class JobTitleNotFoundError extends NotFoundError {
  constructor() {
    super('Job title not found', {}, 'job_title.not_found');
  }
}

export class JobTitleNameTakenError extends ConflictError {
  constructor() {
    super('A job title with this name already exists in the department', {}, 'job_title.name_taken');
  }
}

export class JobTitleVersionConflictError extends ConflictError {
  constructor(currentVersion: number) {
    super('The job title was changed meanwhile', { currentVersion }, 'job_title.version_conflict');
  }
}

export class JobTitleInUseError extends ConflictError {
  constructor() {
    super('The job title is assigned to an employee or a metric', {}, 'job_title.in_use');
  }
}

export class WeightNotFoundError extends NotFoundError {
  constructor() {
    super('Weight not found', {}, 'weight.not_found');
  }
}

export class WeightNameTakenError extends ConflictError {
  constructor() {
    super('A weight with this name already exists in the department', {}, 'weight.name_taken');
  }
}

export class WeightVersionConflictError extends ConflictError {
  constructor(currentVersion: number) {
    super('The weight was changed meanwhile', { currentVersion }, 'weight.version_conflict');
  }
}

export class WeightInUseError extends ConflictError {
  constructor() {
    super('The weight is used by a criterion of an assessment', {}, 'weight.in_use');
  }
}

/** The department named by an administrator does not exist (or the viewer has none to work in). */
export class UnknownDepartmentError extends NotFoundError {
  constructor() {
    super('Department not found', {}, 'department.not_found');
  }
}

/** An administrator outside any department must say which one to write to. */
export class DepartmentRequiredError extends ValidationError {
  constructor() {
    super('departmentId is required', { field: 'departmentId' }, 'validation.invalid');
  }
}

/** A project of another department is as missing as an unknown one (INV-1); so is an Azure project that is unknown or switched off. */
export class ProjectNotFoundError extends NotFoundError {
  constructor() {
    super('Project not found', {}, 'project.not_found');
  }
}

export class ProjectInUseError extends ConflictError {
  constructor() {
    super('The project is used by a criterion', {}, 'project.in_use');
  }
}
