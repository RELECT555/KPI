import type { MetricWeights } from '@kpi/scoring';
import type { TxScoped } from '../../../platform/unit-of-work/index.js';
import type { DepartmentId, JobTitleId } from '../../../shared/ids/index.js';
import type { JobTitle } from '../domain/job-title.js';
import type { Project } from '../domain/project.js';
import type { WeightScale } from '../domain/weight-scale.js';

export type JobTitleUpdate =
  | { kind: 'updated'; jobTitle: JobTitle }
  | { kind: 'stale'; currentVersion: number }
  | { kind: 'missing' }
  | { kind: 'name_taken' };

export type JobTitleDelete = { kind: 'deleted' } | { kind: 'stale'; currentVersion: number } | { kind: 'missing' } | { kind: 'in_use' };

export interface JobTitleRepository extends TxScoped<JobTitleRepository> {
  listInDepartment(departmentId: DepartmentId): Promise<JobTitle[]>;
  findInDepartment(departmentId: DepartmentId, id: JobTitleId): Promise<JobTitle | null>;
  /** INV-1 exception: the by-id routes of an administrator (04-contracts §7). */
  findAnyDepartment(id: JobTitleId): Promise<JobTitle | null>;
  /** `null` when the name is taken in the department (case-insensitive). */
  insert(input: { id: JobTitleId; departmentId: DepartmentId; name: string; now: Date }): Promise<JobTitle | null>;
  /** The starting titles of a new department; a name already there is skipped. */
  insertMany(items: readonly { id: JobTitleId; departmentId: DepartmentId; name: string }[], now: Date): Promise<void>;
  update(id: JobTitleId, patch: { name: string; version: number; now: Date }): Promise<JobTitleUpdate>;
  /** Refused as `in_use` while an employee or a metric still refers to the title. */
  delete(id: JobTitleId, version: number): Promise<JobTitleDelete>;
}

export type WeightScaleUpdate =
  | { kind: 'updated'; scale: WeightScale }
  | { kind: 'stale'; currentVersion: number }
  | { kind: 'missing' };

export interface WeightScaleRepository extends TxScoped<WeightScaleRepository> {
  findInDepartment(departmentId: DepartmentId): Promise<WeightScale | null>;
  insert(input: { id: string; departmentId: DepartmentId; weights: MetricWeights; now: Date }): Promise<void>;
  update(departmentId: DepartmentId, patch: { weights: MetricWeights; version: number; now: Date }): Promise<WeightScaleUpdate>;
}

export interface ProjectRepository {
  listInDepartment(departmentId: DepartmentId): Promise<Project[]>;
}
