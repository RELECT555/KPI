import { ValidationError } from '../../../shared/errors/index.js';
import type { DepartmentId, JobTitleId } from '../../../shared/ids/index.js';
import { err, ok, type Result } from '../../../shared/result/index.js';

export interface JobTitle {
  readonly id: JobTitleId;
  readonly departmentId: DepartmentId;
  readonly name: string;
  readonly version: number;
}

export const JOB_TITLE_NAME_MAX = 100;

/** The starting set of a new department (business logic §3). */
export const DEFAULT_JOB_TITLES: readonly string[] = ['Разработчик', 'Аналитик', 'Дизайнер'];

export function validateJobTitleName(raw: string): Result<string, ValidationError> {
  const name = raw.trim();
  if (name.length === 0 || name.length > JOB_TITLE_NAME_MAX) {
    return err(new ValidationError('Job title must be 1–100 characters', { field: 'name' }, 'validation.invalid'));
  }
  return ok(name);
}
