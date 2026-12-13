import type { Clock } from '../../../../platform/clock/index.js';
import type { MetricChangeListener, MetricResetScope } from '../../../../platform/extensions/index.js';
import { brand, type CriterionId, type MetricId, type UserId } from '../../../../shared/ids/index.js';
import type { ReadAssignedMetrics } from '../../../metrics/ports/index.js';
import type { ReadPeriods } from '../../../periods/ports/index.js';
import type { Tx } from '../../../../platform/unit-of-work/index.js';
import type { DepartmentId, PeriodId } from '../../../../shared/ids/index.js';
import type { ResetTarget, ReviewRepository } from '../ports.js';

// Registered with `metrics` (INV-8, business logic §8, Q-K4): a change to a
// metric that touches answers drops the answers BY THIS METRIC of the affected
// employees and sends their reviews back to `draft`; the other metrics stay.
// Works on the ACTIVE quarter only — a published one is immutable (INV-2) and
// `metrics` refuses to change anything while the latest quarter is published.
//
// DEFERRED: Q-K4 — default taken: only the affected metrics reset, and a change
// that really changes nothing was already filtered out by `metrics`.

const ZERO = { employees: 0, reviews: 0, items: 0 };

export function makeMetricReset(deps: {
  reviews: ReviewRepository;
  periods: ReadPeriods;
  metrics: ReadAssignedMetrics;
  clock: Clock;
  isSelectedInTx?: (tx: Tx, departmentId: DepartmentId, periodId: PeriodId, metricId: string) => Promise<boolean>;
}): MetricChangeListener {
  async function targetOf(tx: Tx, scope: MetricResetScope): Promise<ResetTarget | null> {
    const period = await deps.periods.current(scope.departmentId);
    if (!period || period.status !== 'active') return null;
    if (deps.isSelectedInTx && !(await deps.isSelectedInTx(tx, scope.departmentId, period.id, scope.metricId))) return null;
    // A quarter with a metric plan: the metrics are chosen per review, so only the reviews holding the metric are
    // affected, and re-targeting the metric at other job titles touches nobody.
    const selected = period.legacyMetricPlan
      ? (await deps.periods.participants(scope.departmentId, period.id)).filter((p) =>
          scope.employees.kind === 'all'
            ? true
            : scope.employees.kind === 'only'
              ? scope.employees.jobTitleIds.includes(p.jobTitleId)
              : !scope.employees.jobTitleIds.includes(p.jobTitleId),
        )
      : scope.employees.kind === 'all'
        ? (await deps.reviews.withTx(tx).holdersOf(scope.departmentId, period.id, [scope.metricId])).map((h) => ({ employeeId: brand<UserId>(h.employeeId) }))
        : [];
    const criterionIds = scope.criterionIds
      ? scope.criterionIds.map((id) => brand<CriterionId>(id))
      : await deps.metrics.criterionIdsOf(scope.departmentId, brand<MetricId>(scope.metricId));
    if (selected.length === 0 || criterionIds.length === 0) return null;
    return { departmentId: scope.departmentId, periodId: period.id, employeeIds: selected.map((p) => p.employeeId), criterionIds };
  }

  return {
    async previewResetInTx(tx, scope) {
      const target = await targetOf(tx, scope);
      return target ? deps.reviews.withTx(tx).previewAnswerReset(target) : ZERO;
    },
    async applyResetInTx(tx, scope) {
      const target = await targetOf(tx, scope);
      return target ? deps.reviews.withTx(tx).applyAnswerReset(target, deps.clock.now()) : ZERO;
    },
  };
}
