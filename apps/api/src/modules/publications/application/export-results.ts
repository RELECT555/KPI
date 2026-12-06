import { ActionForbiddenError, type PermissionChecker, type Viewer } from '../../../platform/extensions/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import type { PeriodId } from '../../../shared/ids/index.js';
import { asResult, err, type Result } from '../../../shared/result/index.js';
import { renderResultsCsv } from '../domain/csv.js';
import { PublicationPeriodNotFoundError } from '../domain/errors.js';
import { RESULTS_EXPORT } from './extensions/actions.js';
import { loadTeamResults, type TeamResultsDeps } from './team-results.js';

export interface ExportResultsDeps extends TeamResultsDeps {
  checker: PermissionChecker;
}

export interface ResultsExport {
  filename: string;
  csv: string;
}

// `resultsExport` — `results.export`. The team table of `resultsTeam` as CSV (Q-K9 columns).
export function makeExportResults(deps: ExportResultsDeps) {
  return async (viewer: Viewer, periodId: PeriodId): Promise<Result<ResultsExport, DomainError>> => {
    if (!(await deps.checker.can(viewer, RESULTS_EXPORT))) return err(new ActionForbiddenError(RESULTS_EXPORT));
    const departmentId = viewer.departmentId;
    if (departmentId === null) return err(new PublicationPeriodNotFoundError());
    return asResult(async () => {
      const { period, result } = await loadTeamResults(deps, departmentId, periodId);
      return {
        filename: `results-${period.year}-q${period.quarter}.csv`,
        csv: renderResultsCsv(
          result.members.map((m) => ({ displayName: m.displayName, jobTitle: m.jobTitle.name, status: m.status, percent: m.percent })),
        ),
      };
    });
  };
}
