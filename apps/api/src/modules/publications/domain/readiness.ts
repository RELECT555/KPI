// Readiness of a quarter for publication: business logic §6, 04-contracts §5.
// A pure function over plain facts; the checks run in a fixed order and the FIRST
// finding is the answer. The same function serves `periodsReadiness` (a plain
// answer) and `periodsPublish` (re-run under the lock of the quarter, a refusal).
//
// DEFERRED: Q-K2 — "Σ of the fixed weights = 100" is required only when the
// department has no manual criterion (the default of the open question).

export type ReadinessReason =
  | 'no_employees'
  | 'no_metrics'
  | 'metric_title_empty'
  | 'weights_sum'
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
  /** `weights_sum`: what the fixed weights add up to now. */
  sum?: number;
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

/** Weights are compared in integer thousandths, so that 33.333 × 3 does not trip on float noise. */
const MILLI = 1000;
const TOTAL_MILLI = 100 * MILLI;
const TOLERANCE_MILLI = 1;

const blank = (title: string): boolean => title.trim().length === 0;

/** `null` = the rule holds. A department with a manual criterion needs no 100% (the weights are normalised). */
function fixedWeightsSum(metrics: readonly ReadinessMetric[]): number | null {
  const criteria = metrics.flatMap((m) => m.criteria);
  if (criteria.some((c) => c.kind === 'manual')) return null;
  const milli = criteria.reduce((acc, c) => acc + Math.round((c.weight ?? 0) * MILLI), 0);
  return Math.abs(TOTAL_MILLI - milli) <= TOLERANCE_MILLI ? null : milli / MILLI;
}

const about = (e: ReadinessEmployee) => ({ employeeId: e.employeeId, employeeName: e.displayName });

export function checkReadiness(input: ReadinessInput): Readiness {
  const { employees, metrics } = input;
  if (employees.length === 0) return { ready: false, reason: 'no_employees' };
  if (metrics.length === 0) return { ready: false, reason: 'no_metrics', action: 'metrics' };
  if (metrics.some((m) => blank(m.title) || m.criteria.some((c) => blank(c.title)))) {
    return { ready: false, reason: 'metric_title_empty', action: 'metrics' };
  }
  const sum = fixedWeightsSum(metrics);
  if (sum !== null) return { ready: false, reason: 'weights_sum', action: 'metrics', sum };

  const withoutMetrics = employees.find((e) => !e.hasAssignedMetrics);
  if (withoutMetrics) return { ready: false, reason: 'employee_without_metrics', action: 'metrics', ...about(withoutMetrics) };
  const notReviewed = employees.find((e) => e.status !== 'reviewed');
  if (notReviewed) return { ready: false, reason: 'review_not_reviewed', action: 'review', ...about(notReviewed) };
  // A manual criterion needs the employee's own answers as well; a fixed-only sheet is scored without them.
  const incomplete = employees.find((e) => !e.scoresComplete || (e.hasManualCriterion && !e.selfComplete));
  if (incomplete) return { ready: false, reason: 'scores_incomplete', action: 'review', ...about(incomplete) };
  return { ready: true };
}
