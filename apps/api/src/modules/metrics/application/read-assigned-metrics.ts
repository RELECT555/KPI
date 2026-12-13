import type { DepartmentId, JobTitleId, PeriodId } from '../../../shared/ids/index.js';
import type { Tx } from '../../../platform/unit-of-work/index.js';
import type { MetricDto, ReadAssignedMetrics } from '../ports/index.js';
import type { MetricRepository } from './ports.js';
import { toMetricDto } from './to-dto.js';

/** Port `ReadAssignedMetrics`: the repository's department-scoped reads, as DTOs. */
export function makeReadAssignedMetrics(deps: { metrics: MetricRepository; plans?: { metricPlan(departmentId: DepartmentId, periodId: PeriodId, tx?: Tx): Promise<readonly string[] | null> } }): ReadAssignedMetrics {
  async function list(departmentId: DepartmentId, periodId?: PeriodId, tx?: Tx): Promise<MetricDto[]> {
    const all = await (tx ? deps.metrics.withTx(tx) : deps.metrics).listInDepartment(departmentId);
    const plan = periodId && deps.plans ? await deps.plans.metricPlan(departmentId, periodId, tx) : null;
    const selected = plan === null ? null : new Set(plan);
    return all.filter((m) => selected === null || selected.has(m.id)).map(toMetricDto);
  }
  return {
    async forJobTitle(departmentId: DepartmentId, jobTitleId: JobTitleId, periodId?: PeriodId, tx?: Tx): Promise<MetricDto[]> {
      const all = await list(departmentId, periodId, tx);
      return all.filter((m) => m.jobTitleIds.length === 0 || m.jobTitleIds.includes(jobTitleId));
    },
    criterionIdsOf: (departmentId, metricId) => deps.metrics.criterionIdsOfMetric(departmentId, metricId),
    listForDepartment: list,
  };
}
