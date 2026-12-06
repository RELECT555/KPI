import type { Readiness, ReadinessReason } from '../model/types';

const REASONS: readonly ReadinessReason[] = [
  'no_employees',
  'no_metrics',
  'metric_title_empty',
  'weights_sum',
  'employee_without_metrics',
  'review_not_reviewed',
  'scores_incomplete',
];

export const isReadinessReason = (value: unknown): value is ReadinessReason =>
  typeof value === 'string' && (REASONS as readonly string[]).includes(value);

/** Values for the `periods:readiness.<reason>` string. The server owns the order of checks: the UI shows the first. */
export function reasonValues(readiness: Pick<Readiness, 'employeeName' | 'sum'>): Record<string, string | number> {
  return { employee: readiness.employeeName ?? '', sum: readiness.sum ?? 0 };
}
