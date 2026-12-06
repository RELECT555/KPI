import type { DepartmentId } from '../../../shared/ids/index.js';
import { ValidationError } from '../../../shared/errors/index.js';
import { err, ok, type Result } from '../../../shared/result/index.js';

export interface Department {
  readonly id: DepartmentId;
  readonly name: string;
  readonly version: number;
}

export const DEPARTMENT_NAME_MAX = 100;

/** Trimmed, non-empty, at most 100 characters. */
export function validateDepartmentName(raw: string): Result<string, ValidationError> {
  const name = raw.trim();
  if (name.length === 0 || name.length > DEPARTMENT_NAME_MAX) {
    return err(new ValidationError('Department name must be 1–100 characters', { field: 'name' }, 'validation.invalid'));
  }
  return ok(name);
}
