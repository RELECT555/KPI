// Readiness of a quarter for publication: business logic §6, 04-contracts §5.
// A pure function over plain facts; the checks run in a fixed order and the FIRST
// finding is the answer. The same function serves `periodsReadiness` (a plain
// answer) and `periodsPublish` (re-run under the lock of the quarter, a refusal).
//
// Q-K2 (decided): there is no "Σ of the weights = 100" check. A weight is the percent of a
// size S/M/L of the department scale and the formula (Σ(weight × score) / 100) does not need weights to sum to 100.

export type ReadinessReason =
  | 'no_employees'
  | 'no_metrics'
  | 'metric_title_empty'
  | 'employee_without_metrics'
  | 'review_not_reviewed'
  | 'scores_incomplete';

export type ReadinessAction = 'metrics' | 'review';

export interface NotReady {
  ready: false;
  reason: ReadinessReason;
  /** Where to go to fix it; absent for `no_employees`. */
  action?: ReadinessAction;
  employeeId?: string;
  employeeName?: string;
}

export type Readiness = { ready: true } | NotReady;

export interface ReadinessCriterion {
  title: string;
  kind: 'fixed' | 'manual';
  /** Percent; `null` for a manual criterion. */
  weight: number | null;
}

export interface ReadinessMetric {
  title: string;
  criteria: readonly ReadinessCriterion[];
}

export interface ReadinessEmployee {
  employeeId: string;
  displayName: string;
  status: 'draft' | 'submitted' | 'reviewed';
  hasAssignedMetrics: boolean;
  hasManualCriterion: boolean;
  /** Every item that takes part in the formula has a manager score, and there is one. */
  scoresComplete: boolean;
  /** The employee answered everything their sheet asks. */
  selfComplete: boolean;
}

export interface ReadinessInput {
  /** The participants of the quarter, in the order the first finding is looked for in. */
  employees: readonly ReadinessEmployee[];
  /** The active metrics of the department. */
  metrics: readonly ReadinessMetric[];
}

const blank = (title: string): boolean => title.trim().length === 0;

const about = (e: ReadinessEmployee) => ({ employeeId: e.employeeId, employeeName: e.displayName });

export function checkReadiness(input: ReadinessInput): Readiness {
  const { employees, metrics } = input;
  if (employees.length === 0) return { ready: false, reason: 'no_employees' };
  if (metrics.length === 0) return { ready: false, reason: 'no_metrics', action: 'metrics' };
  if (metrics.some((m) => blank(m.title) || m.criteria.some((c) => blank(c.title)))) {
    return { ready: false, reason: 'metric_title_empty', action: 'metrics' };
  }

  const withoutMetrics = employees.find((e) => !e.hasAssignedMetrics);
  if (withoutMetrics) return { ready: false, reason: 'employee_without_metrics', action: 'metrics', ...about(withoutMetrics) };
  const notReviewed = employees.find((e) => e.status !== 'reviewed');
  if (notReviewed) return { ready: false, reason: 'review_not_reviewed', action: 'review', ...about(notReviewed) };
  // A manual criterion needs the employee's own answers as well; a fixed-only sheet is scored without them.
  const incomplete = employees.find((e) => !e.scoresComplete || (e.hasManualCriterion && !e.selfComplete));
  if (incomplete) return { ready: false, reason: 'scores_incomplete', action: 'review', ...about(incomplete) };
  return { ready: true };
}
