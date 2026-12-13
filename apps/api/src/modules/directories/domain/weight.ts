import { ValidationError } from '../../../shared/errors/index.js';
import type { DepartmentId, WeightId } from '../../../shared/ids/index.js';
import { err, ok, type Result } from '../../../shared/result/index.js';

/**
 * One entry of the department's dictionary of criterion weights: a name ("S", "Критичный") and the
 * percent of the bonus a criterion of that weight carries. The dictionary is free: the administrator
 * adds, renames, re-values and removes entries, as many as they want (business logic §4.3).
 */
export interface Weight {
  readonly id: WeightId;
  readonly departmentId: DepartmentId;
  readonly name: string;
  /** 1–100, at most two decimals (`numeric(5,2)`). */
  readonly percent: number;
  readonly version: number;
}

export const WEIGHT_NAME_MAX = 50;
export const WEIGHT_PERCENT_MIN = 1;
export const WEIGHT_PERCENT_MAX = 100;

/** What a new department starts with (business logic §4.3). */
export const DEFAULT_WEIGHTS: readonly { name: string; percent: number }[] = [
  { name: 'S', percent: 10 },
  { name: 'M', percent: 15 },
  { name: 'L', percent: 20 },
];

export function validateWeightName(raw: string): Result<string, ValidationError> {
  const name = raw.trim();
  if (name.length === 0 || name.length > WEIGHT_NAME_MAX) {
    return err(new ValidationError('Weight name must be 1–50 characters', { field: 'name' }, 'validation.invalid'));
  }
  return ok(name);
}

export function validateWeightPercent(percent: number): Result<number, ValidationError> {
  const hundredths = percent * 100;
  const ok2 =
    Number.isFinite(percent) &&
    percent >= WEIGHT_PERCENT_MIN &&
    percent <= WEIGHT_PERCENT_MAX &&
    Math.abs(hundredths - Math.round(hundredths)) < 1e-6;
  return ok2 ? ok(percent) : err(new ValidationError('Weight must be 1–100 with at most two decimals', { field: 'percent' }, 'weight.invalid'));
}
