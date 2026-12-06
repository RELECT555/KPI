import { ConflictError, NotFoundError } from '../../../shared/errors/index.js';

export class DepartmentNotFoundError extends NotFoundError {
  constructor() {
    super('Department not found', {}, 'department.not_found');
  }
}

export class DepartmentNameTakenError extends ConflictError {
  constructor() {
    super('A department with this name already exists', {}, 'department.name_taken');
  }
}

export class DepartmentVersionConflictError extends ConflictError {
  constructor(currentVersion: number) {
    super('The department was changed meanwhile', { currentVersion }, 'department.version_conflict');
  }
}
