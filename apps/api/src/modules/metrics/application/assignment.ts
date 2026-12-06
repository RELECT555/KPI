import type { EmployeeSelection } from '../../../platform/extensions/index.js';
import type { JobTitleId } from '../../../shared/ids/index.js';
import { sameSet } from '../domain/metric.js';

/** Who a metric is assigned to as a reset selection: no job titles = the whole team. */
export function selectionOf(jobTitleIds: readonly JobTitleId[]): EmployeeSelection {
  return jobTitleIds.length === 0 ? { kind: 'all' } : { kind: 'only', jobTitleIds };
}

/**
 * The employees whose assignment of the metric CHANGES when the job titles go
 * from `before` to `after` (empty = everyone): those who lose it and those who
 * gain it. `null` = nobody (no real change).
 */
export function assignmentDelta(before: readonly JobTitleId[], after: readonly JobTitleId[]): EmployeeSelection | null {
  if (sameSet(before, after)) return null;
  if (before.length === 0) return { kind: 'except', jobTitleIds: after };
  if (after.length === 0) return { kind: 'except', jobTitleIds: before };
  const changed = [...before.filter((x) => !after.includes(x)), ...after.filter((x) => !before.includes(x))];
  return { kind: 'only', jobTitleIds: changed };
}
