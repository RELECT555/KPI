import { ActionForbiddenError, type PermissionChecker, type Viewer } from '../../../platform/extensions/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import type { JobTitleId, PeriodId } from '../../../shared/ids/index.js';
import { asResult, err, type Result } from '../../../shared/result/index.js';
import { ReviewNotFoundError, ReviewPeriodNotFoundError } from '../domain/errors.js';
import { buildSheet, type ScoredRow } from '../domain/sheet.js';
import { toTeamMemberDto, type TeamMemberDto } from './dto.js';
import { RESULTS_READ_DEPARTMENT } from './extensions/actions.js';
import type { ReviewRepository } from './ports.js';
import { metricsOf, type ReadModelDeps } from './read-model.js';
import { departmentOf } from './shared.js';

export interface ListReviewsDeps extends Pick<ReadModelDeps, 'periods' | 'metrics' | 'employees' | 'jobTitles'> {
  reviews: ReviewRepository;
  checker: PermissionChecker;
}

// `reviewsList` — `results.read.department`. The team of a quarter: status,
// progress and the percent by the manager's scores (`@kpi/scoring`, INV-4).
// All in the department of the viewer (INV-1); a quarter of another one is 404.
export function makeListReviews(deps: ListReviewsDeps) {
  return async (viewer: Viewer, periodId: PeriodId): Promise<Result<TeamMemberDto[], DomainError>> => {
    if (!(await deps.checker.can(viewer, RESULTS_READ_DEPARTMENT))) return err(new ActionForbiddenError(RESULTS_READ_DEPARTMENT));
    const departmentId = departmentOf(viewer);
    if (departmentId === null) return err(new ReviewNotFoundError());

    return asResult(async () => {
      const period = await deps.periods.find(departmentId, periodId);
      if (!period) throw new ReviewPeriodNotFoundError();
      const records = await deps.reviews.listInPeriod(departmentId, periodId);
      const participants = new Map((await deps.periods.participants(departmentId, periodId)).map((p) => [p.employeeId, p.jobTitleId]));
      const allMetrics = await deps.metrics.listForDepartment(departmentId, periodId);
      const profiles = new Map(
        (await deps.employees.findMany(departmentId, records.map((r) => r.header.employeeId))).map((p) => [p.id, p]),
      );
      const titleNames = new Map<JobTitleId, string>();
      for (const jobTitleId of new Set(participants.values())) {
        titleNames.set(jobTitleId, (await deps.jobTitles.find(departmentId, jobTitleId))?.name ?? '');
      }

      return records
        .flatMap((record) => {
          const profile = profiles.get(record.header.employeeId);
          const jobTitleId = participants.get(record.header.employeeId);
          if (!profile || !jobTitleId) return [];
          const sheet = buildSheet<ScoredRow>(record.header.id, metricsOf(period, allMetrics, jobTitleId, record.metricIds), record.items);
          return [toTeamMemberDto(record.header, sheet, { displayName: profile.displayName, jobTitle: { id: jobTitleId, name: titleNames.get(jobTitleId) ?? '' } })];
        })
        .sort((a, b) => a.displayName.localeCompare(b.displayName) || a.employeeId.localeCompare(b.employeeId));
    });
  };
}
