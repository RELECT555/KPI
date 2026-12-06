import type { DepartmentId, JobTitleId, MetricId } from '../../../shared/ids/index.js';
import { err, ok, type Result } from '../../../shared/result/index.js';
import type { Criterion } from './criterion.js';
import { InvalidFieldError } from './errors.js';

export interface Metric {
  readonly id: MetricId;
  readonly departmentId: DepartmentId;
  readonly title: string;
  readonly description: string;
  /** Empty = the whole team (business logic §4.1). */
  readonly jobTitleIds: readonly JobTitleId[];
  /** Active criteria in display order. */
  readonly criteria: readonly Criterion[];
  readonly version: number;
}

export const TITLE_MAX = 100;
export const DESCRIPTION_MAX = 1000;

/** Metric and criterion titles: required, ≤ 100 characters (§4.4). */
export function validateTitle(raw: string): Result<string, InvalidFieldError> {
  const title = raw.trim();
  if (title.length === 0) return err(new InvalidFieldError('title', 'required'));
  if (title.length > TITLE_MAX) return err(new InvalidFieldError('title', 'too_long'));
  return ok(title);
}

/** Descriptions: optional, ≤ 1000 characters (§4.4). */
export function validateDescription(raw: string): Result<string, InvalidFieldError> {
  const description = raw.trim();
  return description.length > DESCRIPTION_MAX ? err(new InvalidFieldError('description', 'too_long')) : ok(description);
}

/** The same title twice means nothing: drop repeats, keep the order. */
export function uniqueIds<T extends string>(ids: readonly T[]): T[] {
  return [...new Set(ids)];
}

export function sameSet(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((x) => b.includes(x));
}
