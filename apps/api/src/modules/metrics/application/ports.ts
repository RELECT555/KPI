import type { TxScoped } from '../../../platform/unit-of-work/index.js';
import type { CriterionId, DepartmentId, JobTitleId, MetricId } from '../../../shared/ids/index.js';
import type { Criterion, CriterionFields } from '../domain/criterion.js';
import type { Metric } from '../domain/metric.js';

export type MetricWrite =
  | { kind: 'written'; metric: Metric }
  | { kind: 'stale'; currentVersion: number }
  | { kind: 'missing' };

export interface MetricRepository extends TxScoped<MetricRepository> {
  /** Active metrics with their criteria and assignment, oldest first. */
  listInDepartment(departmentId: DepartmentId): Promise<Metric[]>;
  findInDepartment(departmentId: DepartmentId, id: MetricId): Promise<Metric | null>;
  /**
   * `FOR UPDATE` on the metric row, then the whole aggregate. Every write to a
   * metric or one of its criteria goes through it: that is what serialises
   * reorders, creations and edits of one metric (lock order: periods → metrics).
   */
  lockInDepartment(departmentId: DepartmentId, id: MetricId): Promise<Metric | null>;
  /** Ids of every criterion of a metric of the department, archived ones too; the metric itself may be archived. */
  criterionIdsOfMetric(departmentId: DepartmentId, metricId: MetricId): Promise<CriterionId[]>;
  insert(input: {
    id: MetricId;
    departmentId: DepartmentId;
    title: string;
    description: string;
    jobTitleIds: readonly JobTitleId[];
    now: Date;
  }): Promise<Metric>;
  /** `version = expected` or nothing; an empty patch only bumps the version (a reorder). */
  update(
    id: MetricId,
    patch: { title?: string; description?: string; jobTitleIds?: readonly JobTitleId[] },
    version: number,
    now: Date,
  ): Promise<MetricWrite>;
  /** Archives and drops the assignment (an archived metric must not pin a job title). */
  archive(id: MetricId, version: number, now: Date): Promise<{ kind: 'archived' } | { kind: 'stale'; currentVersion: number } | { kind: 'missing' }>;
}

export type CriterionWrite =
  | { kind: 'written'; criterion: Criterion }
  | { kind: 'stale'; currentVersion: number }
  | { kind: 'missing' };

export interface CriterionRepository extends TxScoped<CriterionRepository> {
  /** The criterion of an active metric of the department; the metric is reached through its parent, in one query (INV-1). */
  findInDepartment(departmentId: DepartmentId, id: CriterionId): Promise<Criterion | null>;
  /** Appended after the last one; the metric row is locked by the caller. */
  insert(input: { id: CriterionId; metricId: MetricId; fields: CriterionFields; now: Date }): Promise<Criterion>;
  update(id: CriterionId, fields: CriterionFields, version: number, now: Date): Promise<CriterionWrite>;
  /** Soft delete: published quarters keep answers that point at the criterion. Frees its project. */
  archive(id: CriterionId, version: number, now: Date): Promise<{ kind: 'archived' } | { kind: 'stale'; currentVersion: number } | { kind: 'missing' }>;
  /** Renumbers 1..n in the given order. */
  setPositions(metricId: MetricId, orderedIds: readonly CriterionId[], now: Date): Promise<void>;
}
