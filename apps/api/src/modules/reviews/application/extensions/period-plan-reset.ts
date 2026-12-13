import type { Clock } from '../../../../platform/clock/index.js';
import type { PeriodPlanChange, PeriodPlanChangeListener, ResetImpact } from '../../../../platform/extensions/index.js';
import type { Tx } from '../../../../platform/unit-of-work/index.js';
import { brand, type CriterionId, type MetricId } from '../../../../shared/ids/index.js';
import type { ReadAssignedMetrics } from '../../../metrics/ports/index.js';
import type { ReadPeriods } from '../../../periods/ports/index.js';
import type { ResetTarget, ReviewRepository } from '../ports.js';

/** One target per employee: changed criteria are combined so counts and versions are not duplicated. */
export function makePeriodPlanReset(deps: { reviews: ReviewRepository; periods: ReadPeriods; metrics: ReadAssignedMetrics; clock: Clock }): PeriodPlanChangeListener {
  async function targets(change: PeriodPlanChange): Promise<ResetTarget[]> {
    const participants = await deps.periods.participants(change.departmentId, change.periodId);
    const criteria = new Map<string, CriterionId[]>();
    for (const metric of change.metrics) criteria.set(metric.id, await deps.metrics.criterionIdsOf(change.departmentId, brand<MetricId>(metric.id)));
    return participants.flatMap((participant) => {
      const applicable = change.metrics.filter((metric) => metric.jobTitleIds.length === 0 || metric.jobTitleIds.includes(participant.jobTitleId));
      if (!applicable.length) return [];
      return [{ departmentId: change.departmentId, periodId: change.periodId, employeeIds: [participant.employeeId], criterionIds: [...new Set(applicable.flatMap((metric) => criteria.get(metric.id) ?? []))] }];
    });
  }
  async function run(tx: Tx, change: PeriodPlanChange, apply: boolean): Promise<ResetImpact> {
    const total = { employees: 0, reviews: 0, items: 0 };
    for (const target of await targets(change)) {
      const impact = apply ? await deps.reviews.withTx(tx).applyAnswerReset(target, deps.clock.now()) : await deps.reviews.withTx(tx).previewAnswerReset(target);
      total.employees += impact.employees; total.reviews += impact.reviews; total.items += impact.items;
    }
    return total;
  }
  return { previewInTx: (tx, change) => run(tx, change, false), applyInTx: (tx, change) => run(tx, change, true) };
}
