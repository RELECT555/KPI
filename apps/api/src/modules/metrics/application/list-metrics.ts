import { ActionForbiddenError, type PermissionChecker, type Viewer } from '../../../platform/extensions/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import { err, ok, type Result } from '../../../shared/result/index.js';
import type { Metric } from '../domain/metric.js';
import { METRIC_MANAGE } from './extensions/actions.js';
import type { MetricRepository } from './ports.js';
import { departmentOf } from './shared.js';

// `metricsList` — `metric.manage`: with criteria and assignment, the viewer's department only.
export function makeListMetrics(deps: { metrics: MetricRepository; checker: PermissionChecker }) {
  return async (viewer: Viewer): Promise<Result<Metric[], DomainError>> => {
    if (!(await deps.checker.can(viewer, METRIC_MANAGE))) return err(new ActionForbiddenError(METRIC_MANAGE));
    const department = departmentOf(viewer);
    if (!department.ok) return department;
    return ok(await deps.metrics.listInDepartment(department.value));
  };
}
