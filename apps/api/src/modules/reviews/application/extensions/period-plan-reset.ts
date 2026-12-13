import type { Clock } from '../../../../platform/clock/index.js';
import type { PeriodPlanChange, PeriodPlanChangeListener, ResetImpact } from '../../../../platform/extensions/index.js';
import type { Tx } from '../../../../platform/unit-of-work/index.js';
import { brand, type CriterionId, type MetricId, type UserId } from '../../../../shared/ids/index.js';
import type { ReadAssignedMetrics } from '../../../metrics/ports/index.js';
import type { ReadPeriods } from '../../../periods/ports/index.js';
import type { ResetTarget, ReviewRepository } from '../ports.js';

// A change of a quarter's plan (INV-8). Two worlds:
// - the quarter had no plan until now: employees followed their job title. Answers of the metrics that left go,
//   and every review gets the metrics its job title implied, limited to the new plan;
// - the quarter already has a plan: the metrics are chosen per review. Answers of a metric that left go from the
//   reviews that held it, and the metric leaves those reviews. A metric that joins is given to nobody: the manager
//   drags it onto the employees it concerns.

/** One target per employee: changed criteria are combined so counts and versions are not duplicated. */
export function makePeriodPlanReset(deps: { reviews: ReviewRepository; periods: ReadPeriods; metrics: ReadAssignedMetrics; clock: Clock }): PeriodPlanChangeListener {
  async function criteriaOf(change: PeriodPlanChange, metricIds: readonly string[]): Promise<Map<string, CriterionId[]>> {
    const criteria = new Map<string, CriterionId[]>();
    for (const id of metricIds) criteria.set(id, await deps.metrics.criterionIdsOf(change.departmentId, brand<MetricId>(id)));
    return criteria;
  }

  async function byJobTitle(change: PeriodPlanChange): Promise<ResetTarget[]> {
    const participants = await deps.periods.participants(change.departmentId, change.periodId);
    const criteria = await criteriaOf(change, change.metrics.map((m) => m.id));
    return participants.flatMap((participant) => {
      const applicable = change.metrics.filter((metric) => metric.jobTitleIds.length === 0 || metric.jobTitleIds.includes(participant.jobTitleId));
      if (!applicable.length) return [];
      return [{ departmentId: change.departmentId, periodId: change.periodId, employeeIds: [participant.employeeId], criterionIds: [...new Set(applicable.flatMap((metric) => criteria.get(metric.id) ?? []))] }];
    });
  }

  async function byHolding(tx: Tx, change: PeriodPlanChange): Promise<ResetTarget[]> {
    const holders = await deps.reviews.withTx(tx).holdersOf(change.departmentId, change.periodId, change.removedIds);
    const criteria = await criteriaOf(change, change.removedIds);
    const perEmployee = new Map<string, Set<CriterionId>>();
    for (const h of holders) {
      const set = perEmployee.get(h.employeeId) ?? new Set<CriterionId>();
      for (const c of criteria.get(h.metricId) ?? []) set.add(c);
      perEmployee.set(h.employeeId, set);
    }
    return [...perEmployee].flatMap(([employeeId, set]) =>
      set.size === 0 ? [] : [{ departmentId: change.departmentId, periodId: change.periodId, employeeIds: [brand<UserId>(employeeId)], criterionIds: [...set] }],
    );
  }

  /** The metrics every review of a quarter that has just got a plan starts with: what its job title implied, inside the plan. */
  async function materialize(tx: Tx, change: PeriodPlanChange): Promise<void> {
    const catalog = await deps.metrics.listForDepartment(change.departmentId);
    const inPlan = new Set(change.plan);
    const participants = await deps.periods.participants(change.departmentId, change.periodId);
    await deps.reviews.withTx(tx).addMetrics(
      change.periodId,
      participants.map((p) => ({
        employeeId: p.employeeId,
        metricIds: catalog.filter((m) => inPlan.has(m.id) && (m.jobTitleIds.length === 0 || m.jobTitleIds.includes(p.jobTitleId))).map((m) => m.id),
      })),
    );
  }

  async function run(tx: Tx, change: PeriodPlanChange, apply: boolean): Promise<ResetImpact> {
    const total = { employees: 0, reviews: 0, items: 0 };
    for (const target of change.converted ? await byJobTitle(change) : await byHolding(tx, change)) {
      const impact = apply ? await deps.reviews.withTx(tx).applyAnswerReset(target, deps.clock.now()) : await deps.reviews.withTx(tx).previewAnswerReset(target);
      total.employees += impact.employees; total.reviews += impact.reviews; total.items += impact.items;
    }
    if (apply) {
      if (change.converted) await materialize(tx, change);
      else await deps.reviews.withTx(tx).dropMetrics(change.periodId, change.removedIds);
    }
    return total;
  }
  return { previewInTx: (tx, change) => run(tx, change, false), applyInTx: (tx, change) => run(tx, change, true) };
}
