import { ActionForbiddenError, type PermissionChecker, type Viewer } from '../../../platform/extensions/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import type { MetricId } from '../../../shared/ids/index.js';
import { err, ok, type Result } from '../../../shared/result/index.js';
import { MetricNotFoundError } from '../domain/errors.js';
import type { Metric } from '../domain/metric.js';
import { METRIC_MANAGE } from './extensions/actions.js';
import type { MetricRepository } from './ports.js';
import { departmentOf } from './shared.js';

// `metricsGet` — `metric.manage`. A metric of another department is as missing as an unknown id (INV-1).
export function makeGetMetric(deps: { metrics: MetricRepository; checker: PermissionChecker }) {
  return async (viewer: Viewer, id: MetricId): Promise<Result<Metric, DomainError>> => {
    if (!(await deps.checker.can(viewer, METRIC_MANAGE))) return err(new ActionForbiddenError(METRIC_MANAGE));
    const department = departmentOf(viewer);
    if (!department.ok) return err(new MetricNotFoundError());
    const metric = await deps.metrics.findInDepartment(department.value, id);
    return metric ? ok(metric) : err(new MetricNotFoundError());
  };
}
