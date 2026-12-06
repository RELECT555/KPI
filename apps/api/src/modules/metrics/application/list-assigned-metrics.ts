import { ActionForbiddenError, type PermissionChecker, type Viewer } from '../../../platform/extensions/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import type { DepartmentId, JobTitleId, UserId } from '../../../shared/ids/index.js';
import { err, ok, type Result } from '../../../shared/result/index.js';
import { PERIOD_READ } from '../../periods/ports/index.js';
import type { MetricDto, ReadAssignedMetrics } from '../ports/index.js';

/**
 * The job title of one person of one department. `metrics` has no edge to
 * `users`, so it names the need itself; the composition root satisfies it with the
 * port of the module that owns users.
 */
export interface ViewerJobTitles {
  find(departmentId: DepartmentId, userId: UserId): Promise<JobTitleId | null>;
}

// `metricsAssigned` — `period.read`: the metrics assigned to the viewer by their
// job title (and those of the whole team), criteria included, archived ones never.
// It is how an employee reads `/metrics` without `metric.manage`. Reads only the
// viewer's own department and the viewer's own title; a person without a title (a
// manager) has nothing assigned and gets an empty list — they use `metricsList`.
export function makeListAssignedMetrics(deps: {
  assigned: ReadAssignedMetrics;
  viewerJobTitles: ViewerJobTitles;
  checker: PermissionChecker;
}) {
  return async (viewer: Viewer): Promise<Result<MetricDto[], DomainError>> => {
    if (!(await deps.checker.can(viewer, PERIOD_READ))) return err(new ActionForbiddenError(PERIOD_READ));
    if (viewer.departmentId === null) return err(new ActionForbiddenError(PERIOD_READ));
    const jobTitleId = await deps.viewerJobTitles.find(viewer.departmentId, viewer.id);
    if (jobTitleId === null) return ok([]);
    return ok(await deps.assigned.forJobTitle(viewer.departmentId, jobTitleId));
  };
}
