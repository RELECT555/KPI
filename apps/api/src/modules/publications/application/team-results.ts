import { FORMULA_VERSION } from '@kpi/scoring';
import type { TxRunner } from '../../../platform/unit-of-work/index.js';
import type { DepartmentId, PeriodId } from '../../../shared/ids/index.js';
import type { PeriodDto, ReadPeriods } from '../../periods/ports/index.js';
import { PublicationPeriodNotFoundError } from '../domain/errors.js';
import { toSnapshotMember, type TeamResultDto } from './dto.js';
import { loadFacts, type FactsDeps } from './facts.js';
import type { SnapshotRepository } from './ports.js';

export interface TeamResultsDeps extends FactsDeps {
  snapshots: SnapshotRepository;
  periods: ReadPeriods;
  runInTx: TxRunner;
}

/**
 * The results of a department's quarter for its manager, shared by `resultsTeam` and
 * `resultsExport`. A published quarter is read from the snapshot only (INV-2); an active
 * one is worked out now from the live sheets and nothing is written. Throws
 * `period.not_found` for a foreign or unknown quarter (INV-1).
 */
export async function loadTeamResults(
  deps: TeamResultsDeps,
  departmentId: DepartmentId,
  periodId: PeriodId,
): Promise<{ period: PeriodDto; result: TeamResultDto }> {
  const period = await deps.periods.find(departmentId, periodId);
  if (!period) throw new PublicationPeriodNotFoundError();

  if (period.status === 'published') {
    const quarter = await deps.snapshots.findQuarter(departmentId, periodId);
    // `markPublishedInTx` and the snapshot commit together: a published quarter without one is a bug, not an answer.
    if (!quarter) throw new Error(`period ${periodId} is published but has no snapshot`);
    const employees = await deps.snapshots.listEmployees(departmentId, periodId);
    return {
      period,
      result: {
        periodId,
        status: 'published',
        formulaVersion: quarter.formulaVersion,
        publishedAt: quarter.createdAt.toISOString(),
        members: employees.map((e) => toSnapshotMember(e.payload)).sort(byName),
      },
    };
  }

  const facts = await deps.runInTx((tx) => loadFacts(deps, tx, departmentId, periodId));
  return {
    period,
    result: {
      periodId,
      status: 'active',
      formulaVersion: FORMULA_VERSION,
      publishedAt: null,
      members: facts.reviews.map((r) => ({
        reviewId: r.reviewId,
        employeeId: r.employeeId,
        displayName: facts.names.get(r.employeeId) ?? '',
        jobTitle: { id: r.jobTitleId, name: r.jobTitleName },
        status: r.status,
        // `@kpi/scoring` through `reviews` (INV-4); nothing here recomputes it.
        percent: r.percent,
      })),
    },
  };
}

const byName = (a: { displayName: string; employeeId: string }, b: { displayName: string; employeeId: string }) =>
  a.displayName.localeCompare(b.displayName) || a.employeeId.localeCompare(b.employeeId);
