import type { DepartmentId, JobTitleId } from '../../../shared/ids/index.js';
import type { MetricDto, ReadAssignedMetrics } from '../ports/index.js';
import type { MetricRepository } from './ports.js';
import { toMetricDto } from './to-dto.js';

/** Port `ReadAssignedMetrics`: the repository's department-scoped reads, as DTOs. */
export function makeReadAssignedMetrics(deps: { metrics: MetricRepository }): ReadAssignedMetrics {
  return {
    async forJobTitle(departmentId: DepartmentId, jobTitleId: JobTitleId): Promise<MetricDto[]> {
      const all = await deps.metrics.listInDepartment(departmentId);
      return all.filter((m) => m.jobTitleIds.length === 0 || m.jobTitleIds.includes(jobTitleId)).map(toMetricDto);
    },
    criterionIdsOf: (departmentId, metricId) => deps.metrics.criterionIdsOfMetric(departmentId, metricId),
    async listForDepartment(departmentId: DepartmentId): Promise<MetricDto[]> {
      return (await deps.metrics.listInDepartment(departmentId)).map(toMetricDto);
    },
  };
}
