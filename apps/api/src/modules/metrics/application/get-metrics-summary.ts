import { ActionForbiddenError, type PermissionChecker, type Viewer } from '../../../platform/extensions/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import { err, ok, type Result } from '../../../shared/result/index.js';
import { summarizeWeights, type WeighedCriterion, type WeightsSummary } from '../domain/weights.js';
import { METRIC_MANAGE } from './extensions/actions.js';
import type { MetricRepository } from './ports.js';
import { departmentOf } from './shared.js';

// `metricsSummary` — `metric.manage`: how far the `fixed` weights of the whole
// department are from 100% ("distributed / remaining / exceeded"). Informational:
// the rule itself is checked at publication (Q-K2).
export function makeGetMetricsSummary(deps: { metrics: MetricRepository; checker: PermissionChecker }) {
  return async (viewer: Viewer): Promise<Result<WeightsSummary, DomainError>> => {
    if (!(await deps.checker.can(viewer, METRIC_MANAGE))) return err(new ActionForbiddenError(METRIC_MANAGE));
    const department = departmentOf(viewer);
    if (!department.ok) return department;
    const metrics = await deps.metrics.listInDepartment(department.value);
    const criteria: WeighedCriterion[] = metrics.flatMap((m) =>
      m.criteria.map((c): WeighedCriterion => (c.kind === 'fixed' ? { kind: 'fixed', weight: c.weight } : { kind: 'manual' })),
    );
    return ok(summarizeWeights(criteria));
  };
}
