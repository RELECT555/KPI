import type { CriterionId, DepartmentId, JobTitleId, MetricId, PeriodId, ProjectId } from '../../../shared/ids/index.js';
import type { Tx } from '../../../platform/unit-of-work/index.js';

// Public surface of `metrics` for modules that list it in `deps`
// (docs/architecture/module-graph.json). Narrow, named by need; DTOs, not
// domain objects.

export interface CriterionDto {
  id: CriterionId;
  metricId: MetricId;
  kind: 'fixed' | 'manual';
  title: string;
  description: string;
  position: number;
  /** `fixed`: percent. `null` for `manual`. */
  weight: number | null;
  /** `manual`: free text or a project of the directory. `null` for `fixed`. */
  source: 'free' | 'projects' | null;
  /** `manual`: the S/M/L weights copied from the scale when the criterion was made. `null` for `fixed`. */
  weights: { s: number; m: number; l: number } | null;
  projectId: ProjectId | null;
  version: number;
}

export interface MetricDto {
  id: MetricId;
  departmentId: DepartmentId;
  title: string;
  description: string;
  /** Empty = the whole team. */
  jobTitleIds: JobTitleId[];
  /** Active criteria, in display order. */
  criteria: CriterionDto[];
  /** Guards the metric itself, its assignment and the order of its criteria. */
  version: number;
}

/** Reads of the metrics a department has, always inside it (INV-1). Archived metrics and criteria never appear. */
export interface ReadAssignedMetrics {
  /** The metrics an employee with this job title answers: assigned to it, or to the whole team. */
  forJobTitle(departmentId: DepartmentId, jobTitleId: JobTitleId, periodId?: PeriodId, tx?: Tx): Promise<MetricDto[]>;
  /** Every active metric of the department (readiness: are there metrics, do the weights add up). */
  listForDepartment(departmentId: DepartmentId, periodId?: PeriodId, tx?: Tx): Promise<MetricDto[]>;
  /**
   * Ids of EVERY criterion of the metric, archived ones included (answers of the
   * active quarter may still point at them): `reviews` needs them to drop the
   * answers of a metric that has just been archived or changed.
   */
  criterionIdsOf(departmentId: DepartmentId, metricId: MetricId): Promise<CriterionId[]>;
}
