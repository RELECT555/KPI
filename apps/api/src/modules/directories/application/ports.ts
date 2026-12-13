import type { TxScoped } from '../../../platform/unit-of-work/index.js';
import type { DepartmentId, JobTitleId, ProjectId, WeightId } from '../../../shared/ids/index.js';
import type { AzureProjectDto, AzureProjectRaw, AzureProjectRecord } from '../domain/azure-project.js';
import type { JobTitle } from '../domain/job-title.js';
import type { Project } from '../domain/project.js';
import type { Weight } from '../domain/weight.js';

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

export type WeightUpdate =
  | { kind: 'updated'; weight: Weight }
  | { kind: 'stale'; currentVersion: number }
  | { kind: 'missing' }
  | { kind: 'name_taken' };

export type WeightDelete = { kind: 'deleted' } | { kind: 'stale'; currentVersion: number } | { kind: 'missing' } | { kind: 'in_use' };

export interface WeightRepository extends TxScoped<WeightRepository> {
  /** Smallest percent first, then by name. */
  listInDepartment(departmentId: DepartmentId): Promise<Weight[]>;
  findInDepartment(departmentId: DepartmentId, id: WeightId): Promise<Weight | null>;
  /** INV-1 exception: the by-id routes of an administrator (04-contracts §7). */
  findAnyDepartment(id: WeightId): Promise<Weight | null>;
  /** `null` when the name is taken in the department (case-insensitive). */
  insert(input: { id: WeightId; departmentId: DepartmentId; name: string; percent: number; now: Date }): Promise<Weight | null>;
  /** The starting weights of a new department. */
  insertMany(items: readonly { id: WeightId; departmentId: DepartmentId; name: string; percent: number }[], now: Date): Promise<void>;
  update(id: WeightId, patch: { name: string; percent: number; version: number; now: Date }): Promise<WeightUpdate>;
  /** Refused as `in_use` while a criterion of an assessment still carries the weight (the foreign key says so). */
  delete(id: WeightId, version: number): Promise<WeightDelete>;
}

export type ProjectDelete = { kind: 'deleted' } | { kind: 'missing' } | { kind: 'in_use' };

export interface NewProject {
  id: ProjectId;
  departmentId: DepartmentId;
  name: string;
  color: string;
  externalId: string;
  now: Date;
}

export interface ProjectRepository extends TxScoped<ProjectRepository> {
  listInDepartment(departmentId: DepartmentId): Promise<Project[]>;
  /** By id inside one department; a foreign project is `null`. */
  findInDepartment(departmentId: DepartmentId, id: ProjectId): Promise<Project | null>;
  /** INV-1 exception: the by-id route of an administrator (04-contracts §7). */
  findAnyDepartment(id: ProjectId): Promise<Project | null>;
  /** The projects of the department that came from these Azure ids. */
  listByExternalIds(departmentId: DepartmentId, externalIds: readonly string[]): Promise<Project[]>;
  /** Idempotent by `(department, external_id)`: returns only the rows it created, an existing one is left as it is. */
  insertMissing(items: readonly NewProject[]): Promise<Project[]>;
  /** Refused as `in_use` while a criterion still refers to the project (the foreign key says so). */
  delete(id: ProjectId): Promise<ProjectDelete>;
}

/** The projects of the Azure DevOps organization, straight from the network: slow and may fail. */
export interface AzureProjectsSource {
  fetchProjects(): Promise<readonly AzureProjectRaw[]>;
}

export interface CachedAzureProject {
  id: string;
  externalId: string;
  name: string;
}

/** The cache of Azure projects (`azure_projects`). */
export interface AzureProjectsRepository extends TxScoped<AzureProjectsRepository> {
  upsertAll(projects: AzureProjectRecord[], at: Date): Promise<void>;
  /** Projects not in `externalIds` stop being offered; the rows stay. */
  deactivateMissing(externalIds: string[], at: Date): Promise<void>;
  /** Active projects with `attached` computed for one department (`null` = none attached). */
  listActive(departmentId: DepartmentId | null): Promise<AzureProjectDto[]>;
  /** The active ones among these cache ids; unknown and switched-off ids are absent. */
  findActive(ids: readonly string[]): Promise<CachedAzureProject[]>;
}
