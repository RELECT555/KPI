import type { Tx } from '../../../platform/unit-of-work/index.js';
import type { DepartmentId, PeriodId } from '../../../shared/ids/index.js';
import type { MetricDto, ReadAssignedMetrics } from '../../metrics/ports/index.js';
import type { ReadReviewsForPublication, ReviewForPublicationDto } from '../../reviews/ports/index.js';
import type { ReadEmployeeProfiles } from '../../users/ports/index.js';
import type { ReadinessInput } from '../domain/readiness.js';

export interface FactsDeps {
  reviews: ReadReviewsForPublication;
  metrics: ReadAssignedMetrics;
  employees: ReadEmployeeProfiles;
}

/** What readiness, the snapshot and the live team results are all made of: one read of the quarter. */
export interface Facts {
  /** In the order of the names, so the "first employee" of a finding is the same everywhere. */
  reviews: ReviewForPublicationDto[];
  metrics: MetricDto[];
  names: ReadonlyMap<string, string>;
}

export async function loadFacts(deps: FactsDeps, tx: Tx, departmentId: DepartmentId, periodId: PeriodId): Promise<Facts> {
  const reviews = await deps.reviews.listForPeriodInTx(tx, departmentId, periodId);
  const profiles = await deps.employees.findMany(
    departmentId,
    reviews.map((r) => r.employeeId),
  );
  const names = new Map<string, string>(profiles.map((p) => [p.id, p.displayName]));
  const nameOf = (id: string) => names.get(id) ?? '';
  return {
    reviews: [...reviews].sort((a, b) => nameOf(a.employeeId).localeCompare(nameOf(b.employeeId)) || a.employeeId.localeCompare(b.employeeId)),
    metrics: await deps.metrics.listForDepartment(departmentId, periodId, tx),
    names,
  };
}

export function readinessInputOf(facts: Facts): ReadinessInput {
  return {
    employees: facts.reviews.map((r) => ({
      employeeId: r.employeeId,
      displayName: facts.names.get(r.employeeId) ?? '',
      status: r.status,
      hasAssignedMetrics: r.hasAssignedMetrics,
      hasManualCriterion: r.hasManualCriterion,
      scoresComplete: r.scoresComplete,
      selfComplete: r.selfComplete,
    })),
    metrics: facts.metrics,
  };
}
